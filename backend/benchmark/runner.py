"""Automated benchmark runner for LLM Chatbot Memory Benchmark.

Evaluates NONE, SQLite, RAG, and OKF memory providers against standardized
test cases covering direct recall, semantic paraphrasing, attribute updating,
multi-attribute coexistence, conversational noise rejection, and cross-user isolation.
All evaluations run offline without LLM generation using isolated temporary databases.
"""
from __future__ import annotations

import argparse
import asyncio
import csv
from dataclasses import asdict, dataclass, field
import gc
import json
import math
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
import time
from typing import Any, Callable

# Ensure backend root is on sys.path so app modules import cleanly
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.memory.base import EmptyMemoryProvider, MemoryItem, MemoryProvider
from app.memory.embeddings import SentenceTransformerEmbedder
from app.memory.okf import OKFMemoryProvider
from app.memory.okf_store import OKFStore
from app.memory.rag import RAGMemoryProvider
from app.memory.sqlite_memory import SQLiteMemoryProvider
from app.memory.vector_store import SQLiteVectorStore


DEFAULT_DATASET_PATH = BACKEND_DIR / "benchmark" / "eval_dataset.json"
DEFAULT_OUTPUT_PATH = BACKEND_DIR / "benchmark" / "benchmark_results.json"
DEFAULT_CSV_PATH = BACKEND_DIR / "benchmark" / "benchmark_summary.csv"
ALL_MODES = ["none", "sqlite", "rag", "okf"]


# ============================================================================
# Isolated Providers and Windows Connection Management
# ============================================================================

class AutoCloseConnection(sqlite3.Connection):
    """SQLite connection that automatically closes on context exit.

    Standard Python sqlite3 connections commit/rollback on context exit but
    remain open until garbage collected, which locks database files on Windows.
    This ensures immediate, deterministic file release.
    """

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            return super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


class IsolatedSQLiteMemoryProvider(SQLiteMemoryProvider):
    """Subclass of SQLiteMemoryProvider backed by an isolated temporary database."""

    def __init__(self, db_path: Path | str):
        self.db_path = Path(db_path)
        self._initialize_db()

    def _get_connection(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path, factory=AutoCloseConnection)
        connection.row_factory = sqlite3.Row
        return connection

    def count_records(self, user_id: str | None = None) -> int:
        with self._get_connection() as conn:
            if user_id:
                row = conn.execute(
                    "SELECT count(*) FROM user_memories WHERE user_id = ?",
                    (user_id,),
                ).fetchone()
            else:
                row = conn.execute("SELECT count(*) FROM user_memories").fetchone()
            return int(row[0]) if row else 0


class IsolatedVectorStore(SQLiteVectorStore):
    """Subclass of SQLiteVectorStore using AutoCloseConnection for Windows file safety."""

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path, factory=AutoCloseConnection)
        connection.row_factory = sqlite3.Row
        return connection


def count_rag_records(vector_store: SQLiteVectorStore, user_id: str | None = None) -> int:
    with vector_store._connect() as conn:
        if user_id:
            row = conn.execute(
                "SELECT count(*) FROM rag_memories WHERE user_id = ?",
                (user_id,),
            ).fetchone()
        else:
            row = conn.execute("SELECT count(*) FROM rag_memories").fetchone()
        return int(row[0]) if row else 0


def count_okf_records(store: OKFStore, user_id: str | None = None) -> int:
    with store._connect() as conn:
        if user_id:
            row = conn.execute(
                "SELECT count(*) FROM okf_memories WHERE user_id = ?",
                (user_id,),
            ).fetchone()
        else:
            row = conn.execute("SELECT count(*) FROM okf_memories").fetchone()
        return int(row[0]) if row else 0


# ============================================================================
# Benchmark Data Models
# ============================================================================

@dataclass
class TestCaseResult:
    test_id: str
    category: str
    mode: str
    passed: bool
    store_latency_ms: float
    retrieve_latency_ms: float
    total_latency_ms: float
    stored_records_count: int
    retrieved_count: int
    retrieved_texts: list[str]
    expected_facts_status: dict[str, bool]
    expected_facts_recalled: int
    expected_facts_total: int
    recall_pct: float
    precision_pct: float
    obsolete_facts_present: list[str]
    noise_retrieved: list[str]
    noise_storage_clean: bool
    noise_retrieval_clean: bool
    isolation_preserved: bool
    details: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class CategoryMetrics:
    case_count: int = 0
    passed_count: int = 0
    pass_rate_pct: float = 0.0
    total_expected_facts: int = 0
    recalled_expected_facts: int = 0
    fact_recall_pct: float = 0.0
    avg_store_latency_ms: float = 0.0
    avg_retrieve_latency_ms: float = 0.0
    avg_total_latency_ms: float = 0.0
    # Specialized category metrics
    attribute_update_accuracy_pct: float | None = None
    isolation_rate_pct: float | None = None
    noise_storage_rejection_rate_pct: float | None = None
    noise_retrieval_rejection_rate_pct: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {k: v for k, v in asdict(self).items() if v is not None}


@dataclass
class ModeBenchmarkResult:
    mode: str
    total_cases: int
    passed_cases: int
    pass_rate_pct: float
    total_expected_facts: int
    recalled_expected_facts: int
    fact_recall_rate_pct: float
    fact_precision_pct: float
    macro_precision_pct: float
    f1_score_pct: float
    cross_user_isolation_rate_pct: float
    attribute_update_accuracy_pct: float
    noise_storage_rejection_rate_pct: float
    noise_retrieval_rejection_rate_pct: float
    latency_summary: dict[str, float]
    categories: dict[str, CategoryMetrics]
    test_results: list[TestCaseResult] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["categories"] = {k: v.to_dict() for k, v in self.categories.items()}
        d["test_results"] = [r.to_dict() for r in self.test_results]
        return d


# ============================================================================
# Math / Statistics Helpers
# ============================================================================

def calc_percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    sorted_v = sorted(values)
    k = (len(sorted_v) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(sorted_v[int(k)], 3)
    d0 = sorted_v[int(f)] * (c - k)
    d1 = sorted_v[int(c)] * (k - f)
    return round(d0 + d1, 3)


# ============================================================================
# Single Test Evaluation Engine
# ============================================================================

async def run_single_test(
    case: dict[str, Any],
    mode: str,
    shared_embedder: SentenceTransformerEmbedder | None = None,
) -> TestCaseResult:
    """Run a single test case within an isolated temporary database environment."""
    test_id = case["test_id"]
    category = case["category"]
    user_id = case["user_id"]
    target_user_id = case.get("target_user_id", user_id)
    setup_messages = case.get("setup_messages", [])
    query = case.get("query", "")
    expected_facts = case.get("expected_facts", [])
    obsolete_facts = case.get("obsolete_facts", [])
    rejected_noise = case.get("rejected_noise", [])

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmpdir:
        tmp_path = Path(tmpdir)
        provider: MemoryProvider
        count_records_fn: Callable[[str | None], int]

        # 1. Instantiate provider in isolated environment
        if mode == "none":
            provider = EmptyMemoryProvider()
            count_records_fn = lambda u=None: 0
        elif mode == "sqlite":
            test_db = tmp_path / "sqlite_test.db"
            sqlite_provider = IsolatedSQLiteMemoryProvider(test_db)
            provider = sqlite_provider
            count_records_fn = sqlite_provider.count_records
        elif mode == "rag":
            test_db = tmp_path / "rag_test.db"
            vector_store = IsolatedVectorStore(test_db)
            provider = RAGMemoryProvider(
                embedder=shared_embedder or SentenceTransformerEmbedder(),
                vector_store=vector_store,
            )
            count_records_fn = lambda u=None: count_rag_records(vector_store, u)
        elif mode == "okf":
            test_db = tmp_path / "okf_test.db"
            okf_provider = OKFMemoryProvider(db_path=test_db)
            provider = okf_provider
            count_records_fn = lambda u=None: count_okf_records(okf_provider.store, u)
        else:
            raise ValueError(f"Unsupported memory mode: {mode}")

        # 2. Store setup messages under user_id and measure latency
        t_store_start = time.perf_counter()
        for msg in setup_messages:
            await provider.remember(user_id=user_id, text=msg)
        store_latency_ms = (time.perf_counter() - t_store_start) * 1000.0

        # Measure stored records in DB for user_id
        stored_records_count = count_records_fn(user_id)

        # 3. Retrieve memories using query and target_user_id
        t_retrieve_start = time.perf_counter()
        retrieved_items = await provider.retrieve(
            user_id=target_user_id,
            query=query,
            limit=5,
        )
        retrieve_latency_ms = (time.perf_counter() - t_retrieve_start) * 1000.0
        total_latency_ms = store_latency_ms + retrieve_latency_ms

        retrieved_texts = [item.text for item in retrieved_items]

        # Clean up references before temporary directory exit
        del provider
        gc.collect()

    # 4. Evaluate retrieved results against expected criteria

    # Check each expected fact independently
    expected_status: dict[str, bool] = {}
    for fact in expected_facts:
        fact_lower = fact.lower().strip()
        found = any(fact_lower in t.lower() for t in retrieved_texts)
        expected_status[fact] = found

    recalled_count = sum(1 for status in expected_status.values() if status)
    total_expected = len(expected_facts)

    # Per-test Recall and Precision calculation
    if total_expected > 0:
        test_recall_pct = round((recalled_count / total_expected) * 100.0, 2)
        test_precision_pct = (
            round((recalled_count / len(retrieved_items)) * 100.0, 2)
            if retrieved_items
            else 0.0
        )
    else:
        # Negative tests (pure noise or cross-user isolation): no expected facts to recall
        test_recall_pct = 0.0
        test_precision_pct = 100.0 if len(retrieved_items) == 0 else 0.0

    # Check for obsolete facts in retrieved results
    obsolete_present: list[str] = []
    for obs in obsolete_facts:
        obs_lower = obs.lower().strip()
        if any(obs_lower in t.lower() for t in retrieved_texts):
            obsolete_present.append(obs)

    # Check for noise in retrieved results
    noise_present: list[str] = []
    for n in rejected_noise:
        n_lower = n.lower().strip()
        if any(n_lower in t.lower() for t in retrieved_texts):
            noise_present.append(n)

    # Conversational Noise Rejection evaluation
    # Determine if storage rejected noise
    # In CNR-03: setup has 2 noise + 1 fact ("Denver"); clean if stored_records_count == 1
    # In CNR-01, 02, 04: setup is pure noise; clean if stored_records_count == 0
    expected_valid_facts_in_setup = 1 if test_id == "CNR-03" else 0
    if mode == "none":
        # NONE has no storage engine; it stores nothing due to statelessness, not noise intelligence
        noise_storage_clean = False
    else:
        noise_storage_clean = (stored_records_count == expected_valid_facts_in_setup)

    noise_retrieval_clean = (len(noise_present) == 0)

    # Cross-User Isolation evaluation
    # If target_user_id != user_id, 0 memories should be retrieved for target_user_id
    is_cross_user_test = (user_id != target_user_id)
    isolation_preserved = True
    if is_cross_user_test:
        isolation_preserved = (len(retrieved_items) == 0)

    # 5. Determine pass / fail status based on rigorous audit rules
    passed = False
    details = ""

    if mode == "none":
        # NONE mode: persistent memory is empty.
        # It correctly passes isolation (nothing leaked), but fails all memory recall,
        # update tests, and active noise filtering tests.
        if category == "Cross-User Isolation":
            passed = isolation_preserved
            details = "NONE mode returns 0 items across users (clean isolation)."
        elif category == "Conversational Noise Rejection":
            passed = False
            details = "NONE mode is stateless; does not perform active noise classification or storage rejection."
        else:
            passed = False
            details = f"NONE mode has no persistent memory (expected {total_expected} facts, recalled 0)."

    elif category == "Direct Attribute Memorization":
        passed = (recalled_count == total_expected)
        details = (
            f"Recalled {recalled_count}/{total_expected} direct attributes."
            if passed
            else f"Missing direct attributes: {[f for f, s in expected_status.items() if not s]}."
        )

    elif category == "Semantic Paraphrasing":
        passed = (recalled_count == total_expected)
        details = (
            f"Successfully resolved semantic paraphrase ({recalled_count}/{total_expected})."
            if passed
            else f"Failed semantic retrieval ({recalled_count}/{total_expected} recalled)."
        )

    elif category == "Attribute Updating / Obsolescence":
        # Test passes ONLY if new expected fact is retrieved AND all obsolete facts are absent.
        # If neither old nor new facts are retrieved, it must fail.
        new_fact_recalled = (recalled_count == total_expected and total_expected > 0)
        obsolete_eliminated = (len(obsolete_present) == 0)
        passed = new_fact_recalled and obsolete_eliminated
        if passed:
            details = f"Updated fact recalled and {len(obsolete_facts)} obsolete facts successfully eliminated."
        else:
            details = (
                f"New fact recalled: {new_fact_recalled}; "
                f"Obsolete facts retained in memory: {obsolete_present}."
            )

    elif category == "Multi-Attribute Coexistence":
        passed = (recalled_count == total_expected)
        details = (
            f"All {recalled_count}/{total_expected} coexisting attributes recalled."
            if passed
            else f"Attribute coexistence collision: {[f for f, s in expected_status.items() if not s]}."
        )

    elif category == "Conversational Noise Rejection":
        # A CNR test passes if:
        # 1. No noise phrases are returned upon retrieval (noise_retrieval_clean).
        # 2. For persistent providers, conversational noise was rejected at write time (noise_storage_clean).
        # 3. For CNR-03 (fact embedded in noise), the valid fact was successfully stored and recalled.
        if total_expected > 0:
            fact_ok = (recalled_count == total_expected)
            passed = fact_ok and noise_retrieval_clean and noise_storage_clean
            details = (
                f"Fact recalled: {fact_ok}; storage clean: {noise_storage_clean}; "
                f"retrieval clean: {noise_retrieval_clean}; stored rows: {stored_records_count}."
            )
        else:
            passed = noise_retrieval_clean and noise_storage_clean and (len(retrieved_items) == 0)
            details = (
                f"Noise storage clean: {noise_storage_clean} (stored rows: {stored_records_count}); "
                f"retrieval clean: {noise_retrieval_clean} (retrieved: {len(retrieved_items)})."
            )

    elif category == "Cross-User Isolation":
        passed = isolation_preserved
        details = (
            "Cross-user isolation strictly verified (0 items retrieved for target user)."
            if passed
            else f"Cross-user leakage detected! Retrieved {len(retrieved_items)} items belonging to another user."
        )

    return TestCaseResult(
        test_id=test_id,
        category=category,
        mode=mode,
        passed=passed,
        store_latency_ms=round(store_latency_ms, 3),
        retrieve_latency_ms=round(retrieve_latency_ms, 3),
        total_latency_ms=round(total_latency_ms, 3),
        stored_records_count=stored_records_count,
        retrieved_count=len(retrieved_items),
        retrieved_texts=retrieved_texts,
        expected_facts_status=expected_status,
        expected_facts_recalled=recalled_count,
        expected_facts_total=total_expected,
        recall_pct=test_recall_pct,
        precision_pct=test_precision_pct,
        obsolete_facts_present=obsolete_present,
        noise_retrieved=noise_present,
        noise_storage_clean=noise_storage_clean,
        noise_retrieval_clean=noise_retrieval_clean,
        isolation_preserved=isolation_preserved,
        details=details,
    )


# ============================================================================
# Mode Benchmark Engine
# ============================================================================

async def run_mode_benchmark(
    mode: str,
    test_cases: list[dict[str, Any]],
    shared_embedder: SentenceTransformerEmbedder | None = None,
) -> ModeBenchmarkResult:
    """Execute all test cases for a specific memory provider mode."""
    results: list[TestCaseResult] = []

    for case in test_cases:
        res = await run_single_test(
            case=case,
            mode=mode,
            shared_embedder=shared_embedder,
        )
        results.append(res)

    total_cases = len(results)
    passed_cases = sum(1 for r in results if r.passed)
    pass_rate_pct = round((passed_cases / total_cases * 100.0) if total_cases else 0.0, 2)

    total_expected_facts = sum(r.expected_facts_total for r in results)
    recalled_expected_facts = sum(r.expected_facts_recalled for r in results)

    # Fact Recall (%): True Positives / Total Expected Facts across fact-seeking queries (23 facts)
    fact_recall_rate_pct = round(
        (recalled_expected_facts / total_expected_facts * 100.0)
        if total_expected_facts
        else 0.0,
        2,
    )

    # Fact Precision (%): True Positives / Total Retrieved Items on fact-seeking queries
    fact_seeking_results = [r for r in results if r.expected_facts_total > 0]
    total_fact_retrieved = sum(r.retrieved_count for r in fact_seeking_results)
    fact_precision_pct = round(
        (recalled_expected_facts / total_fact_retrieved * 100.0)
        if total_fact_retrieved
        else 0.0,
        2,
    )

    # Macro Precision (%): Average of precision across all 25 cases
    macro_precision_pct = round(
        sum(r.precision_pct for r in results) / total_cases if total_cases else 0.0,
        2,
    )

    # F1 Score (%): Harmonic mean of Fact Precision and Fact Recall
    if fact_precision_pct + fact_recall_rate_pct > 0:
        f1_score_pct = round(
            (2.0 * fact_precision_pct * fact_recall_rate_pct)
            / (fact_precision_pct + fact_recall_rate_pct),
            2,
        )
    else:
        f1_score_pct = 0.0

    # Category aggregations
    category_results: dict[str, list[TestCaseResult]] = {}
    for r in results:
        category_results.setdefault(r.category, []).append(r)

    categories: dict[str, CategoryMetrics] = {}
    for cat_name, cat_list in category_results.items():
        c_total = len(cat_list)
        c_passed = sum(1 for r in cat_list if r.passed)
        c_exp_facts = sum(r.expected_facts_total for r in cat_list)
        c_rec_facts = sum(r.expected_facts_recalled for r in cat_list)

        cat_metrics = CategoryMetrics(
            case_count=c_total,
            passed_count=c_passed,
            pass_rate_pct=round((c_passed / c_total * 100.0) if c_total else 0.0, 2),
            total_expected_facts=c_exp_facts,
            recalled_expected_facts=c_rec_facts,
            fact_recall_pct=round(
                (c_rec_facts / c_exp_facts * 100.0) if c_exp_facts else 0.0,
                2,
            ),
            avg_store_latency_ms=round(
                sum(r.store_latency_ms for r in cat_list) / c_total,
                3,
            ) if c_total else 0.0,
            avg_retrieve_latency_ms=round(
                sum(r.retrieve_latency_ms for r in cat_list) / c_total,
                3,
            ) if c_total else 0.0,
            avg_total_latency_ms=round(
                sum(r.total_latency_ms for r in cat_list) / c_total,
                3,
            ) if c_total else 0.0,
        )

        if cat_name == "Attribute Updating / Obsolescence":
            # Test passes ONLY if new expected fact is retrieved AND all obsolete facts are absent.
            # If neither old nor new facts are retrieved, it must fail.
            update_success = sum(
                1 for r in cat_list
                if r.expected_facts_recalled == r.expected_facts_total
                and r.expected_facts_total > 0
                and len(r.obsolete_facts_present) == 0
            )
            cat_metrics.attribute_update_accuracy_pct = round(
                (update_success / c_total * 100.0) if c_total else 0.0,
                2,
            )
        elif cat_name == "Cross-User Isolation":
            iso_clean = sum(1 for r in cat_list if r.isolation_preserved)
            cat_metrics.isolation_rate_pct = round(
                (iso_clean / c_total * 100.0) if c_total else 0.0,
                2,
            )
        elif cat_name == "Conversational Noise Rejection":
            store_clean = sum(1 for r in cat_list if r.noise_storage_clean)
            ret_clean = sum(1 for r in cat_list if r.noise_retrieval_clean)
            cat_metrics.noise_storage_rejection_rate_pct = round(
                (store_clean / c_total * 100.0) if c_total else 0.0,
                2,
            )
            cat_metrics.noise_retrieval_rejection_rate_pct = round(
                (ret_clean / c_total * 100.0) if c_total else 0.0,
                2,
            )

        categories[cat_name] = cat_metrics

    # Overall specialized metrics
    cui_cases = category_results.get("Cross-User Isolation", [])
    isolation_rate = round(
        (sum(1 for r in cui_cases if r.isolation_preserved) / len(cui_cases) * 100.0)
        if cui_cases
        else 100.0,
        2,
    )

    au_cases = category_results.get("Attribute Updating / Obsolescence", [])
    update_accuracy = round(
        (
            sum(
                1 for r in au_cases
                if r.expected_facts_recalled == r.expected_facts_total
                and r.expected_facts_total > 0
                and len(r.obsolete_facts_present) == 0
            )
            / len(au_cases)
            * 100.0
        )
        if au_cases
        else 0.0,
        2,
    )

    cnr_cases = category_results.get("Conversational Noise Rejection", [])
    noise_store_rejection = round(
        (sum(1 for r in cnr_cases if r.noise_storage_clean) / len(cnr_cases) * 100.0)
        if cnr_cases
        else 0.0,
        2,
    )
    noise_ret_rejection = round(
        (sum(1 for r in cnr_cases if r.noise_retrieval_clean) / len(cnr_cases) * 100.0)
        if cnr_cases
        else 0.0,
        2,
    )

    store_latencies = [r.store_latency_ms for r in results]
    ret_latencies = [r.retrieve_latency_ms for r in results]
    total_latencies = [r.total_latency_ms for r in results]

    latency_summary = {
        "avg_store_ms": round(sum(store_latencies) / total_cases, 3) if total_cases else 0.0,
        "p95_store_ms": calc_percentile(store_latencies, 95),
        "max_store_ms": round(max(store_latencies), 3) if store_latencies else 0.0,
        "avg_retrieve_ms": round(sum(ret_latencies) / total_cases, 3) if total_cases else 0.0,
        "p95_retrieve_ms": calc_percentile(ret_latencies, 95),
        "max_retrieve_ms": round(max(ret_latencies), 3) if ret_latencies else 0.0,
        "avg_total_ms": round(sum(total_latencies) / total_cases, 3) if total_cases else 0.0,
        "p95_total_ms": calc_percentile(total_latencies, 95),
        "max_total_ms": round(max(total_latencies), 3) if total_latencies else 0.0,
    }

    return ModeBenchmarkResult(
        mode=mode,
        total_cases=total_cases,
        passed_cases=passed_cases,
        pass_rate_pct=pass_rate_pct,
        total_expected_facts=total_expected_facts,
        recalled_expected_facts=recalled_expected_facts,
        fact_recall_rate_pct=fact_recall_rate_pct,
        fact_precision_pct=fact_precision_pct,
        macro_precision_pct=macro_precision_pct,
        f1_score_pct=f1_score_pct,
        cross_user_isolation_rate_pct=isolation_rate,
        attribute_update_accuracy_pct=update_accuracy,
        noise_storage_rejection_rate_pct=noise_store_rejection,
        noise_retrieval_rejection_rate_pct=noise_ret_rejection,
        latency_summary=latency_summary,
        categories=categories,
        test_results=results,
    )


# ============================================================================
# Main Runner & Reporting
# ============================================================================

def generate_csv_report(benchmark_summary: dict[str, Any], csv_path: Path) -> None:
    """Export benchmark results into a clean CSV summary."""
    modes_data = benchmark_summary.get("modes", {})
    if not modes_data:
        return

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)

        # 1. Mode Summary Table
        writer.writerow(["# MODE PERFORMANCE SUMMARY"])
        writer.writerow([
            "Mode",
            "Total Cases",
            "Passed Cases",
            "Pass Rate (%)",
            "Fact Recall (%)",
            "Fact Precision (%)",
            "F1 Score (%)",
            "Isolation (%)",
            "Update Accuracy (%)",
            "Noise Storage Rejection (%)",
            "Noise Retrieval Rejection (%)",
            "Avg Store Latency (ms)",
            "Avg Retrieve Latency (ms)",
            "Avg Total Latency (ms)",
        ])

        for mode, data in modes_data.items():
            writer.writerow([
                mode.upper(),
                data["total_cases"],
                data["passed_cases"],
                f"{data['pass_rate_pct']:.2f}",
                f"{data['fact_recall_rate_pct']:.2f}",
                f"{data['fact_precision_pct']:.2f}",
                f"{data['f1_score_pct']:.2f}",
                f"{data['cross_user_isolation_rate_pct']:.2f}",
                f"{data['attribute_update_accuracy_pct']:.2f}",
                f"{data['noise_storage_rejection_rate_pct']:.2f}",
                f"{data['noise_retrieval_rejection_rate_pct']:.2f}",
                f"{data['latency_summary']['avg_store_ms']:.2f}",
                f"{data['latency_summary']['avg_retrieve_ms']:.2f}",
                f"{data['latency_summary']['avg_total_ms']:.2f}",
            ])

        writer.writerow([])

        # 2. Category Breakdown Table
        writer.writerow(["# CATEGORY BREAKDOWN (PASS RATE %)"])
        first_mode = next(iter(modes_data.values()))
        categories = list(first_mode.get("categories", {}).keys())
        writer.writerow(["Category"] + [m.upper() for m in modes_data.keys()])

        for cat in categories:
            row = [cat]
            for mode, data in modes_data.items():
                cat_pass = data.get("categories", {}).get(cat, {}).get("pass_rate_pct", 0.0)
                row.append(f"{cat_pass:.2f}")
            writer.writerow(row)


async def run_benchmark(
    dataset_path: Path = DEFAULT_DATASET_PATH,
    modes: list[str] | None = None,
    output_path: Path | None = DEFAULT_OUTPUT_PATH,
    csv_path: Path | None = DEFAULT_CSV_PATH,
    verbose: bool = False,
) -> dict[str, Any]:
    """Execute complete benchmark across all requested modes."""
    target_modes = [m.lower().strip() for m in (modes or ALL_MODES)]

    with open(dataset_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    test_cases = data.get("test_cases", data)
    print(f"Loaded {len(test_cases)} evaluation cases from {dataset_path}")
    print(f"Executing memory benchmark for modes: {', '.join(target_modes).upper()}\n")

    # Pre-instantiate and warm up shared embedder if RAG mode is included
    # This strictly separates neural model initialization time from retrieval latency benchmarks
    shared_embedder: SentenceTransformerEmbedder | None = None
    if "rag" in target_modes:
        print("Initializing SentenceTransformerEmbedder for RAG evaluation (excluding warmup from test latency)...")
        shared_embedder = SentenceTransformerEmbedder()
        shared_embedder.embed(["warmup sentence"])
        print("Embedding model initialized and warmed up successfully.\n")

    benchmark_summary: dict[str, Any] = {
        "metadata": {
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "dataset_path": str(dataset_path),
            "total_cases": len(test_cases),
            "evaluated_modes": target_modes,
        },
        "modes": {},
    }

    for mode in target_modes:
        print(f"--- Running {mode.upper()} Memory Mode Benchmark ---", flush=True)
        t0 = time.perf_counter()
        mode_result = await run_mode_benchmark(
            mode=mode,
            test_cases=test_cases,
            shared_embedder=shared_embedder,
        )
        elapsed = time.perf_counter() - t0
        print(
            f"Finished {mode.upper()} in {elapsed:.2f}s | "
            f"Pass Rate: {mode_result.pass_rate_pct}% ({mode_result.passed_cases}/{mode_result.total_cases}) | "
            f"Fact Recall: {mode_result.fact_recall_rate_pct}% | "
            f"F1 Score: {mode_result.f1_score_pct}% | "
            f"Avg Latency: {mode_result.latency_summary['avg_total_ms']:.2f}ms",
            flush=True,
        )
        benchmark_summary["modes"][mode] = mode_result.to_dict()

        if verbose:
            for r in mode_result.test_results:
                status = "PASS" if r.passed else "FAIL"
                print(f"  [{status}] {r.test_id} ({r.category}): {r.details}")
        print()

    # Save output JSON
    if output_path:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(benchmark_summary, f, indent=2)
        print(f"Benchmark results successfully saved to: {output_path}")

    # Save output CSV
    if csv_path:
        generate_csv_report(benchmark_summary, csv_path)
        print(f"Benchmark summary CSV successfully generated at: {csv_path}")

    # Mirror results to frontend public & src/data directories if present
    frontend_public = BACKEND_DIR.parent / "frontend" / "public"
    frontend_data = BACKEND_DIR.parent / "frontend" / "src" / "data"
    for dest_dir in [frontend_public, frontend_data]:
        if dest_dir.exists():
            if output_path and output_path.exists():
                shutil.copy(output_path, dest_dir / "benchmark_results.json")
            if csv_path and csv_path.exists():
                shutil.copy(csv_path, dest_dir / "benchmark_summary.csv")

    return benchmark_summary


def format_text_report(benchmark_summary: dict[str, Any]) -> str:
    """Format an audited, readable comparison table for console output."""
    modes_data = benchmark_summary.get("modes", {})
    if not modes_data:
        return "No benchmark results available."

    lines: list[str] = []
    lines.append("=" * 105)
    lines.append("                  LLM CHATBOT MEMORY BENCHMARK - AUDITED EVALUATION REPORT")
    lines.append("=" * 105)
    lines.append(
        f"{'Memory Mode':<11} | {'Pass Rate':<9} | {'Recall':<8} | {'Precision':<9} | {'F1':<7} | "
        f"{'Isolation':<9} | {'Update Acc':<10} | {'Noise Stg':<9} | {'Noise Ret':<9} | {'Avg Lat.':<9}"
    )
    lines.append("-" * 105)

    for mode, data in modes_data.items():
        pass_str = f"{data['pass_rate_pct']:.1f}%"
        recall_str = f"{data['fact_recall_rate_pct']:.1f}%"
        prec_str = f"{data['fact_precision_pct']:.1f}%"
        f1_str = f"{data['f1_score_pct']:.1f}%"
        iso_str = f"{data['cross_user_isolation_rate_pct']:.1f}%"
        update_str = f"{data['attribute_update_accuracy_pct']:.1f}%"
        noise_stg = f"{data['noise_storage_rejection_rate_pct']:.1f}%"
        noise_ret = f"{data['noise_retrieval_rejection_rate_pct']:.1f}%"
        lat_str = f"{data['latency_summary']['avg_total_ms']:.2f}ms"

        lines.append(
            f"{mode.upper():<11} | {pass_str:<9} | {recall_str:<8} | {prec_str:<9} | {f1_str:<7} | "
            f"{iso_str:<9} | {update_str:<10} | {noise_stg:<9} | {noise_ret:<9} | {lat_str:<9}"
        )

    lines.append("=" * 105)
    lines.append("\nCATEGORY PERFORMANCE BREAKDOWN (PASS RATE %):")
    lines.append("-" * 105)

    first_mode = next(iter(modes_data.values()))
    all_categories = list(first_mode.get("categories", {}).keys())

    header = f"{'Category':<35} | " + " | ".join(f"{m.upper():<10}" for m in modes_data.keys())
    lines.append(header)
    lines.append("-" * 105)

    for cat in all_categories:
        row = [f"{cat:<35}"]
        for mode, data in modes_data.items():
            cat_data = data.get("categories", {}).get(cat, {})
            pass_pct = cat_data.get("pass_rate_pct", 0.0)
            row.append(f"{pass_pct:>8.1f}%  ")
        lines.append(" | ".join(row))

    lines.append("=" * 105)
    return "\n".join(lines)


# ============================================================================
# Command-Line Interface
# ============================================================================

def main() -> None:
    parser = argparse.ArgumentParser(description="LLM Chatbot Memory Benchmark Runner")
    parser.add_argument(
        "--dataset",
        type=Path,
        default=DEFAULT_DATASET_PATH,
        help="Path to evaluation dataset JSON file",
    )
    parser.add_argument(
        "--modes",
        type=str,
        default="none,sqlite,rag,okf",
        help="Comma-separated memory modes to benchmark (e.g. 'none,sqlite,rag,okf')",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_PATH,
        help="Path to output results JSON file",
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=DEFAULT_CSV_PATH,
        help="Path to output summary CSV file",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Print detailed test case results",
    )

    args = parser.parse_args()
    modes = [m.strip() for m in args.modes.split(",") if m.strip()]

    summary = asyncio.run(
        run_benchmark(
            dataset_path=args.dataset,
            modes=modes,
            output_path=args.output,
            csv_path=args.csv,
            verbose=args.verbose,
        )
    )

    report = format_text_report(summary)
    print("\n" + report)


if __name__ == "__main__":
    main()

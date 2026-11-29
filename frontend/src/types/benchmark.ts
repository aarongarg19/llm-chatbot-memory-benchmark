export interface LatencySummary {
  avg_store_ms: number;
  p95_store_ms: number;
  max_store_ms: number;
  avg_retrieve_ms: number;
  p95_retrieve_ms: number;
  max_retrieve_ms: number;
  avg_total_ms: number;
  p95_total_ms: number;
  max_total_ms: number;
}

export interface CategoryMetric {
  case_count: number;
  passed_count: number;
  pass_rate_pct: number;
  total_expected_facts: number;
  recalled_expected_facts: number;
  fact_recall_pct: number;
  avg_store_latency_ms: number;
  avg_retrieve_latency_ms: number;
  avg_total_latency_ms: number;
  attribute_update_accuracy_pct?: number;
  isolation_rate_pct?: number;
  noise_storage_rejection_rate_pct?: number;
  noise_retrieval_rejection_rate_pct?: number;
}

export interface TestCaseResultItem {
  test_id: string;
  category: string;
  mode: string;
  passed: boolean;
  store_latency_ms: number;
  retrieve_latency_ms: number;
  total_latency_ms: number;
  stored_records_count: number;
  retrieved_count: number;
  retrieved_texts: string[];
  expected_facts_status: Record<string, boolean>;
  expected_facts_recalled: number;
  expected_facts_total: number;
  recall_pct: number;
  precision_pct: number;
  obsolete_facts_present: string[];
  noise_retrieved: string[];
  noise_storage_clean: boolean;
  noise_retrieval_clean: boolean;
  isolation_preserved: boolean;
  details: string;
}

export interface ModeBenchmarkData {
  mode: string;
  total_cases: number;
  passed_cases: number;
  pass_rate_pct: number;
  total_expected_facts: number;
  recalled_expected_facts: number;
  fact_recall_rate_pct: number;
  fact_precision_pct: number;
  macro_precision_pct: number;
  f1_score_pct: number;
  cross_user_isolation_rate_pct: number;
  attribute_update_accuracy_pct: number;
  noise_storage_rejection_rate_pct: number;
  noise_retrieval_rejection_rate_pct: number;
  latency_summary: LatencySummary;
  categories: Record<string, CategoryMetric>;
  test_results: TestCaseResultItem[];
}

export interface BenchmarkResultsPayload {
  metadata: {
    timestamp: string;
    dataset_path: string;
    total_cases: number;
    evaluated_modes: string[];
  };
  modes: Record<string, ModeBenchmarkData>;
}

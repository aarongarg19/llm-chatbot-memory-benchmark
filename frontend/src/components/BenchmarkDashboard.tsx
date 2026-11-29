import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  Brain,
  CheckCircle2,
  Clock,
  XCircle,
  Download,
  RefreshCw,
  Search,
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  Layers,
  Cpu,
  FileSpreadsheet,
  Info,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { MemoryMode } from '../types/api';
import type {
  BenchmarkResultsPayload,
  ModeBenchmarkData,
  TestCaseResultItem,
} from '../types/benchmark';
import fallbackData from '../data/benchmark_results.json';
import './BenchmarkDashboard.css';

interface BenchmarkDashboardProps {
  backendMode: MemoryMode;
  onBackToChat: () => void;
}

const MODE_COLORS: Record<string, { primary: string; bg: string; border: string; badge: string }> = {
  none: {
    primary: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.1)',
    border: 'rgba(148, 163, 184, 0.3)',
    badge: 'mode-badge-none',
  },
  sqlite: {
    primary: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.1)',
    border: 'rgba(245, 158, 11, 0.3)',
    badge: 'mode-badge-sqlite',
  },
  rag: {
    primary: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.1)',
    border: 'rgba(6, 182, 212, 0.3)',
    badge: 'mode-badge-rag',
  },
  okf: {
    primary: '#10b981',
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.3)',
    badge: 'mode-badge-okf',
  },
};

const MODE_LABELS: Record<string, string> = {
  none: 'NONE (Stateless)',
  sqlite: 'SQLite (Keyword)',
  rag: 'RAG (Embeddings)',
  okf: 'OKF (Structured)',
};

export const BenchmarkDashboard: React.FC<BenchmarkDashboardProps> = ({
  backendMode,
  onBackToChat,
}) => {
  const [data, setData] = useState<BenchmarkResultsPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Tab & Filters State
  const [selectedModeTab, setSelectedModeTab] = useState<'all' | 'none' | 'sqlite' | 'rag' | 'okf'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pass' | 'fail'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedTestId, setExpandedTestId] = useState<string | null>(null);

  // Fetch benchmark results dynamically
  const fetchBenchmarkData = async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await fetch('/benchmark_results.json', { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`Failed to load benchmark results (HTTP ${response.status})`);
      }
      const json: BenchmarkResultsPayload = await response.json();
      setData(json);
    } catch {
      // Fallback to pre-bundled local data if static fetch fails
      if (fallbackData && (fallbackData as unknown as BenchmarkResultsPayload).modes) {
        setData(fallbackData as unknown as BenchmarkResultsPayload);
      } else {
        setLoadError('Unable to load benchmark evaluation results. Please ensure benchmark_results.json exists.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    fetch('/benchmark_results.json', { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: BenchmarkResultsPayload) => {
        if (!isMounted) return;
        setData(json);
        setIsLoading(false);
      })
      .catch(() => {
        if (!isMounted) return;
        if (fallbackData && (fallbackData as unknown as BenchmarkResultsPayload).modes) {
          setData(fallbackData as unknown as BenchmarkResultsPayload);
        } else {
          setLoadError('Unable to load benchmark evaluation results. Please ensure benchmark_results.json exists.');
        }
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Export downloads
  const handleDownloadJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark_results_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = async () => {
    try {
      const res = await fetch('/benchmark_summary.csv', { cache: 'no-cache' });
      if (res.ok) {
        const text = await res.text();
        const blob = new Blob([text], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `benchmark_summary_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return;
      }
    } catch {
      // Fallback: Generate CSV client-side if static file is not reachable
    }

    if (!data) return;
    // Client-side CSV generation
    const rows = [
      ['Mode', 'Pass Rate (%)', 'Fact Recall (%)', 'Fact Precision (%)', 'F1 Score (%)', 'Isolation (%)', 'Update Accuracy (%)', 'Noise Storage Rejection (%)', 'Noise Retrieval Rejection (%)', 'Avg Retrieval Latency (ms)'],
    ];

    Object.entries(data.modes).forEach(([mKey, mData]) => {
      rows.push([
        mKey.toUpperCase(),
        mData.pass_rate_pct.toFixed(2),
        mData.fact_recall_rate_pct.toFixed(2),
        mData.fact_precision_pct.toFixed(2),
        mData.f1_score_pct.toFixed(2),
        mData.cross_user_isolation_rate_pct.toFixed(2),
        mData.attribute_update_accuracy_pct.toFixed(2),
        mData.noise_storage_rejection_rate_pct.toFixed(2),
        mData.noise_retrieval_rejection_rate_pct.toFixed(2),
        mData.latency_summary.avg_retrieve_ms.toFixed(2),
      ]);
    });

    const csvContent = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark_summary_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Distinct categories from data
  const availableCategories = useMemo(() => {
    if (!data) return [];
    const firstMode = Object.values(data.modes)[0];
    return firstMode ? Object.keys(firstMode.categories) : [];
  }, [data]);

  // Combined and filtered test cases
  const filteredTestCases = useMemo(() => {
    if (!data) return [];

    let cases: TestCaseResultItem[] = [];

    if (selectedModeTab === 'all') {
      Object.values(data.modes).forEach((m) => {
        cases = cases.concat(m.test_results);
      });
    } else {
      const modeData = data.modes[selectedModeTab];
      if (modeData) {
        cases = [...modeData.test_results];
      }
    }

    return cases.filter((item) => {
      // Category filter
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      // Pass/Fail filter
      if (statusFilter === 'pass' && !item.passed) return false;
      if (statusFilter === 'fail' && item.passed) return false;
      // Search query
      if (searchQuery.trim()) {
        const queryLower = searchQuery.toLowerCase();
        const matchesId = item.test_id.toLowerCase().includes(queryLower);
        const matchesCategory = item.category.toLowerCase().includes(queryLower);
        const matchesDetails = item.details.toLowerCase().includes(queryLower);
        const matchesTexts = item.retrieved_texts.some((t) => t.toLowerCase().includes(queryLower));
        if (!matchesId && !matchesCategory && !matchesDetails && !matchesTexts) {
          return false;
        }
      }
      return true;
    });
  }, [data, selectedModeTab, categoryFilter, statusFilter, searchQuery]);

  // Loading View
  if (isLoading) {
    return (
      <div className="dashboard-container">
        <div className="dashboard-loading">
          <RefreshCw size={36} className="spinner-icon" />
          <h3>Loading Benchmark Results</h3>
          <p>Processing offline evaluation metrics across memory modes...</p>
        </div>
      </div>
    );
  }

  // Error View
  if (loadError || !data) {
    return (
      <div className="dashboard-container">
        <div className="dashboard-error">
          <AlertTriangle size={42} className="error-icon" />
          <h3>Unable to Load Benchmark Metrics</h3>
          <p>{loadError || 'Benchmark data could not be retrieved from the server.'}</p>
          <div className="error-actions">
            <button type="button" className="retry-btn" onClick={fetchBenchmarkData}>
              <RefreshCw size={16} />
              <span>Retry Load</span>
            </button>
            <button type="button" className="back-chat-btn" onClick={onBackToChat}>
              <ArrowLeft size={16} />
              <span>Return to Chat</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const modesMap = data.modes;
  const activeModeData: ModeBenchmarkData | undefined =
    selectedModeTab !== 'all' ? modesMap[selectedModeTab] : undefined;

  return (
    <div className="dashboard-container">
      {/* 1. Header Toolbar */}
      <div className="dashboard-header">
        <div className="dashboard-title-area">
          <div className="header-breadcrumbs">
            <button type="button" className="back-nav-link" onClick={onBackToChat}>
              <ArrowLeft size={16} />
              <span>Chatbot</span>
            </button>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">Benchmark Dashboard</span>
          </div>
          <div className="title-row">
            <div className="title-icon-badge">
              <BarChart3 size={24} />
            </div>
            <div>
              <h2>Memory Benchmark Metrics & Evaluation</h2>
              <p className="subtitle">
                Audited empirical comparison of NONE, SQLite, RAG, and OKF memory architectures across 25 standardized cases.
              </p>
            </div>
          </div>
        </div>

        <div className="header-actions">
          <div className="live-mode-badge" title="Memory mode currently active on FastAPI backend">
            <span className="live-dot" />
            <span className="live-mode-label">Backend Mode:</span>
            <strong>{backendMode.toUpperCase()}</strong>
          </div>
          <button
            type="button"
            className="action-btn download-btn"
            onClick={handleDownloadJson}
            title="Download complete audited benchmark results in JSON format"
          >
            <Download size={15} />
            <span>JSON</span>
          </button>
          <button
            type="button"
            className="action-btn download-btn"
            onClick={handleDownloadCsv}
            title="Download executive benchmark summary in CSV format"
          >
            <FileSpreadsheet size={15} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="action-btn refresh-btn"
            onClick={fetchBenchmarkData}
            title="Reload latest benchmark results from disk"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* 2. Critical Disclaimers Banner (Requirement 7 & 8) */}
      <div className="callout-banner">
        <div className="callout-item">
          <div className="callout-icon-wrap info">
            <Info size={18} />
          </div>
          <div className="callout-content">
            <h4>Provider Retrieval Latency vs. End-to-End API Latency</h4>
            <p>
              The provider latencies benchmarked below measure pure database lookup, token intersection, and dense vector similarity. They exclude LLM token generation (Qwen 2.5: ~1.5s – 4.0s) and HTTP network transmission.
            </p>
          </div>
        </div>
        <div className="callout-item">
          <div className="callout-icon-wrap warning">
            <ShieldCheck size={18} />
          </div>
          <div className="callout-content">
            <h4>Stateless Baseline Transparency</h4>
            <p>
              <strong>NONE</strong> mode is a stateless baseline without persistence. Its 0% noise storage rejection reflects the absence of memory infrastructure, not intelligent semantic noise classification.
            </p>
          </div>
        </div>
      </div>

      {/* 3. Mode Switcher Tabs */}
      <div className="mode-selector-tabs">
        <button
          type="button"
          className={`mode-tab ${selectedModeTab === 'all' ? 'tab-active' : ''}`}
          onClick={() => setSelectedModeTab('all')}
        >
          <Layers size={16} />
          <span>Cross-Architecture Overview</span>
        </button>
        {Object.entries(modesMap).map(([mKey, mData]) => {
          const isActive = selectedModeTab === mKey;
          return (
            <button
              key={mKey}
              type="button"
              className={`mode-tab ${isActive ? 'tab-active' : ''}`}
              onClick={() => setSelectedModeTab(mKey as 'none' | 'sqlite' | 'rag' | 'okf')}
            >
              <Cpu size={16} />
              <span>{MODE_LABELS[mKey] || mKey.toUpperCase()}</span>
              <span className="tab-pill">{mData.pass_rate_pct.toFixed(0)}%</span>
            </button>
          );
        })}
      </div>

      {/* 4. KPI Cards Section (Requirement 2) */}
      <div className="kpi-grid">
        {selectedModeTab === 'all' ? (
          // Cross-Architecture Multi-KPI Cards
          <>
            <div className="kpi-card card-pass-rate">
              <div className="kpi-card-header">
                <span className="kpi-label">Overall Pass Rate</span>
                <CheckCircle2 size={18} className="kpi-icon" />
              </div>
              <div className="kpi-multi-values">
                {Object.entries(modesMap).map(([mKey, mData]) => (
                  <div key={mKey} className="kpi-row">
                    <span className="kpi-mode-tag" style={{ color: MODE_COLORS[mKey].primary }}>
                      {mKey.toUpperCase()}
                    </span>
                    <strong className="kpi-value">{mData.pass_rate_pct.toFixed(1)}%</strong>
                  </div>
                ))}
              </div>
              <span className="kpi-footer-note">All 25 evaluation test cases combined</span>
            </div>

            <div className="kpi-card card-recall">
              <div className="kpi-card-header">
                <span className="kpi-label">Fact Recall Accuracy</span>
                <Brain size={18} className="kpi-icon" />
              </div>
              <div className="kpi-multi-values">
                {Object.entries(modesMap).map(([mKey, mData]) => (
                  <div key={mKey} className="kpi-row">
                    <span className="kpi-mode-tag" style={{ color: MODE_COLORS[mKey].primary }}>
                      {mKey.toUpperCase()}
                    </span>
                    <strong className="kpi-value">{mData.fact_recall_rate_pct.toFixed(1)}%</strong>
                  </div>
                ))}
              </div>
              <span className="kpi-footer-note">23 positive target facts evaluated</span>
            </div>

            <div className="kpi-card card-f1">
              <div className="kpi-card-header">
                <span className="kpi-label">Precision & F1 Score</span>
                <BarChart3 size={18} className="kpi-icon" />
              </div>
              <div className="kpi-multi-values">
                {Object.entries(modesMap).map(([mKey, mData]) => (
                  <div key={mKey} className="kpi-row">
                    <span className="kpi-mode-tag" style={{ color: MODE_COLORS[mKey].primary }}>
                      {mKey.toUpperCase()}
                    </span>
                    <strong className="kpi-value">
                      P: {mData.fact_precision_pct.toFixed(0)}% | F1: {mData.f1_score_pct.toFixed(0)}%
                    </strong>
                  </div>
                ))}
              </div>
              <span className="kpi-footer-note">Harmonic balance of precision and recall</span>
            </div>

            <div className="kpi-card card-latency">
              <div className="kpi-card-header">
                <span className="kpi-label">Avg Retrieval Latency</span>
                <Clock size={18} className="kpi-icon" />
              </div>
              <div className="kpi-multi-values">
                {Object.entries(modesMap).map(([mKey, mData]) => (
                  <div key={mKey} className="kpi-row">
                    <span className="kpi-mode-tag" style={{ color: MODE_COLORS[mKey].primary }}>
                      {mKey.toUpperCase()}
                    </span>
                    <strong className="kpi-value">
                      {mData.latency_summary.avg_retrieve_ms.toFixed(2)}ms
                    </strong>
                  </div>
                ))}
              </div>
              <span className="kpi-footer-note">Raw provider query lookup time</span>
            </div>
          </>
        ) : (
          // Single Selected Mode Deep-Dive KPIs
          activeModeData && (
            <>
              <div className="kpi-card card-single-primary">
                <div className="kpi-card-header">
                  <span className="kpi-label">Overall Pass Rate</span>
                  <CheckCircle2 size={20} className="kpi-icon" />
                </div>
                <div className="kpi-hero-number">
                  {activeModeData.pass_rate_pct.toFixed(1)}%
                </div>
                <div className="kpi-subtext">
                  {activeModeData.passed_cases} of {activeModeData.total_cases} test cases passed
                </div>
              </div>

              <div className="kpi-card card-single-secondary">
                <div className="kpi-card-header">
                  <span className="kpi-label">Fact Recall Rate</span>
                  <Brain size={20} className="kpi-icon" />
                </div>
                <div className="kpi-hero-number">
                  {activeModeData.fact_recall_rate_pct.toFixed(1)}%
                </div>
                <div className="kpi-subtext">
                  {activeModeData.recalled_expected_facts} of {activeModeData.total_expected_facts} facts retrieved
                </div>
              </div>

              <div className="kpi-card card-single-tertiary">
                <div className="kpi-card-header">
                  <span className="kpi-label">Precision & F1 Score</span>
                  <BarChart3 size={20} className="kpi-icon" />
                </div>
                <div className="kpi-hero-number">
                  {activeModeData.f1_score_pct.toFixed(1)}%
                </div>
                <div className="kpi-subtext">
                  Fact Precision: {activeModeData.fact_precision_pct.toFixed(1)}%
                </div>
              </div>

              <div className="kpi-card card-single-quaternary">
                <div className="kpi-card-header">
                  <span className="kpi-label">Retrieval Latency</span>
                  <Clock size={20} className="kpi-icon" />
                </div>
                <div className="kpi-hero-number">
                  {activeModeData.latency_summary.avg_retrieve_ms.toFixed(2)}ms
                </div>
                <div className="kpi-subtext">
                  p95: {activeModeData.latency_summary.p95_retrieve_ms.toFixed(2)}ms | Total: {activeModeData.latency_summary.avg_total_ms.toFixed(2)}ms
                </div>
              </div>
            </>
          )
        )}
      </div>

      {/* 5. Visual Comparison Charts Section (Requirement 3) */}
      <div className="charts-section">
        <div className="section-header">
          <div className="section-title-wrap">
            <BarChart3 size={20} className="section-title-icon" />
            <h3>Cross-Architecture Comparative Benchmarks</h3>
          </div>
          <span className="section-badge">Empirical Results</span>
        </div>

        <div className="charts-grid">
          {/* Chart 1: Overall Pass Rate */}
          <div className="chart-card">
            <div className="chart-header">
              <h4>Overall Test Pass Rate</h4>
              <span className="chart-unit">% of 25 Cases</span>
            </div>
            <div className="bar-chart-container">
              {Object.entries(modesMap).map(([mKey, mData]) => (
                <div key={mKey} className="chart-bar-group">
                  <div className="bar-label-row">
                    <span className="bar-mode-name">{mKey.toUpperCase()}</span>
                    <span className="bar-val-badge">{mData.pass_rate_pct.toFixed(1)}%</span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${Math.max(mData.pass_rate_pct, 2)}%`,
                        backgroundColor: MODE_COLORS[mKey].primary,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Chart 2: Fact Recall */}
          <div className="chart-card">
            <div className="chart-header">
              <h4>Fact Recall Rate</h4>
              <span className="chart-unit">% of 23 Target Facts</span>
            </div>
            <div className="bar-chart-container">
              {Object.entries(modesMap).map(([mKey, mData]) => (
                <div key={mKey} className="chart-bar-group">
                  <div className="bar-label-row">
                    <span className="bar-mode-name">{mKey.toUpperCase()}</span>
                    <span className="bar-val-badge">{mData.fact_recall_rate_pct.toFixed(1)}%</span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${Math.max(mData.fact_recall_rate_pct, 2)}%`,
                        backgroundColor: MODE_COLORS[mKey].primary,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Chart 3: Attribute Update Accuracy */}
          <div className="chart-card">
            <div className="chart-header">
              <h4>Attribute Update Accuracy</h4>
              <span className="chart-unit">New Fact Kept & Old Removed</span>
            </div>
            <div className="bar-chart-container">
              {Object.entries(modesMap).map(([mKey, mData]) => (
                <div key={mKey} className="chart-bar-group">
                  <div className="bar-label-row">
                    <span className="bar-mode-name">{mKey.toUpperCase()}</span>
                    <span className="bar-val-badge">{mData.attribute_update_accuracy_pct.toFixed(1)}%</span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${Math.max(mData.attribute_update_accuracy_pct, 2)}%`,
                        backgroundColor: MODE_COLORS[mKey].primary,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Chart 4: Noise Storage Rejection */}
          <div className="chart-card">
            <div className="chart-header">
              <h4>Noise Storage Rejection</h4>
              <span className="chart-unit">Chit-Chat Prevented at Write</span>
            </div>
            <div className="bar-chart-container">
              {Object.entries(modesMap).map(([mKey, mData]) => (
                <div key={mKey} className="chart-bar-group">
                  <div className="bar-label-row">
                    <span className="bar-mode-name">{mKey.toUpperCase()}</span>
                    <span className="bar-val-badge">{mData.noise_storage_rejection_rate_pct.toFixed(1)}%</span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${Math.max(mData.noise_storage_rejection_rate_pct, 2)}%`,
                        backgroundColor: MODE_COLORS[mKey].primary,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Chart 5: Average Retrieval Latency */}
          <div className="chart-card chart-card-wide">
            <div className="chart-header">
              <h4>Average Provider Retrieval Latency</h4>
              <span className="chart-unit">Milliseconds (Lower is Faster)</span>
            </div>
            <div className="bar-chart-container">
              {Object.entries(modesMap).map(([mKey, mData]) => {
                const maxLat = Math.max(...Object.values(modesMap).map((m) => m.latency_summary.avg_retrieve_ms), 1);
                const pctOfMax = (mData.latency_summary.avg_retrieve_ms / maxLat) * 100;
                return (
                  <div key={mKey} className="chart-bar-group">
                    <div className="bar-label-row">
                      <span className="bar-mode-name">{mKey.toUpperCase()}</span>
                      <span className="bar-val-badge">{mData.latency_summary.avg_retrieve_ms.toFixed(2)} ms</span>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${Math.max(pctOfMax, 3)}%`,
                          backgroundColor: MODE_COLORS[mKey].primary,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 6. Category-Wise Performance Matrix (Requirement 4) */}
      <div className="category-section">
        <div className="section-header">
          <div className="section-title-wrap">
            <Layers size={20} className="section-title-icon" />
            <h3>Category-Wise Performance Matrix</h3>
          </div>
          <span className="section-badge">6 Dimensions</span>
        </div>

        <div className="category-table-wrapper">
          <table className="category-matrix-table">
            <thead>
              <tr>
                <th className="cat-col-name">Evaluation Category</th>
                <th className="cat-col-mode">NONE</th>
                <th className="cat-col-mode">SQLite</th>
                <th className="cat-col-mode">RAG</th>
                <th className="cat-col-mode">OKF</th>
                <th className="cat-col-analysis">Key Architecture Trade-Off</th>
              </tr>
            </thead>
            <tbody>
              {availableCategories.map((cat) => {
                const noneVal = modesMap.none?.categories[cat]?.pass_rate_pct ?? 0;
                const sqliteVal = modesMap.sqlite?.categories[cat]?.pass_rate_pct ?? 0;
                const ragVal = modesMap.rag?.categories[cat]?.pass_rate_pct ?? 0;
                const okfVal = modesMap.okf?.categories[cat]?.pass_rate_pct ?? 0;

                let tradeOff = '';
                if (cat === 'Direct Attribute Memorization') {
                  tradeOff = 'RAG (100%) and SQLite/OKF (80%) recall direct facts reliably; NONE has 0% persistence.';
                } else if (cat === 'Semantic Paraphrasing') {
                  tradeOff = 'RAG shines (100%) due to dense neural vectors. Lexical SQLite & regex OKF fail on unseen synonyms.';
                } else if (cat === 'Attribute Updating / Obsolescence') {
                  tradeOff = 'OKF is the only mode (100%) that eliminates obsolete facts. RAG & SQLite return stale data.';
                } else if (cat === 'Multi-Attribute Coexistence') {
                  tradeOff = 'OKF stores independent categories without collision (100%); SQLite and RAG score 75%.';
                } else if (cat === 'Conversational Noise Rejection') {
                  tradeOff = 'OKF rejects chit-chat at write time (100%). SQLite and RAG indiscriminately store all noise (0%).';
                } else if (cat === 'Cross-User Isolation') {
                  tradeOff = 'All providers achieved 100% tenant boundary isolation with zero data leakage.';
                }

                return (
                  <tr key={cat}>
                    <td className="cat-cell-title">
                      <strong>{cat}</strong>
                    </td>
                    <td className="cat-cell-score">
                      <span className={`score-badge ${noneVal > 0 ? 'badge-pass' : 'badge-fail'}`}>
                        {noneVal.toFixed(0)}%
                      </span>
                    </td>
                    <td className="cat-cell-score">
                      <span className={`score-badge ${sqliteVal >= 70 ? 'badge-pass' : 'badge-warn'}`}>
                        {sqliteVal.toFixed(0)}%
                      </span>
                    </td>
                    <td className="cat-cell-score">
                      <span className={`score-badge ${ragVal >= 70 ? 'badge-pass' : 'badge-warn'}`}>
                        {ragVal.toFixed(0)}%
                      </span>
                    </td>
                    <td className="cat-cell-score">
                      <span className={`score-badge ${okfVal >= 70 ? 'badge-pass' : 'badge-warn'}`}>
                        {okfVal.toFixed(0)}%
                      </span>
                    </td>
                    <td className="cat-cell-analysis">{tradeOff}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. Detailed Test Case Explorer Table (Requirement 5) */}
      <div className="testcases-section">
        <div className="section-header">
          <div className="section-title-wrap">
            <Search size={20} className="section-title-icon" />
            <h3>Individual Test Case Explorer</h3>
          </div>
          <span className="results-count-pill">
            Showing {filteredTestCases.length} Results
          </span>
        </div>

        {/* Filters Bar */}
        <div className="table-controls-bar">
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input
              type="text"
              placeholder="Search test ID, query, facts, or notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
          </div>

          <div className="dropdown-filter-group">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="filter-select"
            >
              <option value="all">All Categories ({availableCategories.length})</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pass' | 'fail')}
              className="filter-select"
            >
              <option value="all">All Results</option>
              <option value="pass">Passed Only</option>
              <option value="fail">Failed Only</option>
            </select>
          </div>
        </div>

        {/* Data Table */}
        <div className="testcases-table-wrapper">
          <table className="testcases-table">
            <thead>
              <tr>
                <th style={{ width: '100px' }}>Test ID</th>
                <th style={{ width: '90px' }}>Mode</th>
                <th style={{ width: '220px' }}>Category</th>
                <th>Target Expected Facts</th>
                <th>Retrieved Memory Items</th>
                <th style={{ width: '100px' }}>Latency</th>
                <th style={{ width: '95px' }}>Status</th>
                <th style={{ width: '40px' }} />
              </tr>
            </thead>
            <tbody>
              {filteredTestCases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="no-results-cell">
                    No benchmark test cases match your filter criteria.
                  </td>
                </tr>
              ) : (
                filteredTestCases.map((tc, idx) => {
                  const rowKey = `${tc.mode}-${tc.test_id}-${idx}`;
                  const isExpanded = expandedTestId === rowKey;
                  const modeCfg = MODE_COLORS[tc.mode] || MODE_COLORS.none;

                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        className={`testcase-row ${isExpanded ? 'row-expanded' : ''}`}
                        onClick={() => setExpandedTestId(isExpanded ? null : rowKey)}
                      >
                        <td>
                          <span className="test-id-pill">{tc.test_id}</span>
                        </td>
                        <td>
                          <span
                            className="mode-tag-pill"
                            style={{
                              color: modeCfg.primary,
                              backgroundColor: modeCfg.bg,
                              borderColor: modeCfg.border,
                            }}
                          >
                            {tc.mode.toUpperCase()}
                          </span>
                        </td>
                        <td className="category-cell-text">{tc.category}</td>
                        <td>
                          <div className="facts-pill-wrap">
                            {Object.entries(tc.expected_facts_status).length === 0 ? (
                              <span className="empty-fact-pill">None (Negative Test)</span>
                            ) : (
                              Object.entries(tc.expected_facts_status).map(([fText, isFound]) => (
                                <span
                                  key={fText}
                                  className={`fact-pill ${isFound ? 'fact-found' : 'fact-missing'}`}
                                  title={isFound ? 'Fact found in retrieved memory' : 'Fact missing from retrieval'}
                                >
                                  {isFound ? '✓' : '✗'} {fText}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="retrieved-snippets">
                            {tc.retrieved_texts.length === 0 ? (
                              <span className="empty-retrieved-text">0 items returned</span>
                            ) : (
                              tc.retrieved_texts.map((rText, rIdx) => (
                                <span key={rIdx} className="retrieved-snippet-pill" title={rText}>
                                  {rText.length > 36 ? `${rText.slice(0, 36)}...` : rText}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="latency-cell">
                          {tc.retrieve_latency_ms.toFixed(2)} ms
                        </td>
                        <td>
                          <span className={`status-badge ${tc.passed ? 'status-pass' : 'status-fail'}`}>
                            {tc.passed ? (
                              <>
                                <CheckCircle2 size={13} />
                                <span>PASS</span>
                              </>
                            ) : (
                              <>
                                <XCircle size={13} />
                                <span>FAIL</span>
                              </>
                            )}
                          </span>
                        </td>
                        <td className="expand-cell">
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </td>
                      </tr>

                      {/* Expanded Drawer */}
                      {isExpanded && (
                        <tr className="expanded-detail-row">
                          <td colSpan={8}>
                            <div className="expanded-detail-content">
                              <div className="detail-grid">
                                <div className="detail-item">
                                  <label>Test Description & Assertion Details</label>
                                  <p className="detail-notes">{tc.details}</p>
                                </div>
                                <div className="detail-item">
                                  <label>Database Storage Count</label>
                                  <p>{tc.stored_records_count} rows persisted for user</p>
                                </div>
                                {tc.obsolete_facts_present.length > 0 && (
                                  <div className="detail-item alert-detail">
                                    <label>Obsolete Facts Leaked</label>
                                    <p className="leak-warning">{tc.obsolete_facts_present.join(', ')}</p>
                                  </div>
                                )}
                                {tc.noise_retrieved.length > 0 && (
                                  <div className="detail-item alert-detail">
                                    <label>Noise Phrases Leaked into Retrieval</label>
                                    <p className="leak-warning">{tc.noise_retrieved.join(', ')}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

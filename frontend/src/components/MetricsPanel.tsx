import React from 'react';
import { Search, Cpu, Zap, Layers } from 'lucide-react';
import type { MessageMetrics } from '../types/api';
import './MetricsPanel.css';

interface MetricsPanelProps {
  metrics: MessageMetrics;
}

export const MetricsPanel: React.FC<MetricsPanelProps> = ({ metrics }) => {
  const { retrieval_ms, llm_ms, total_ms, memory_mode } = metrics;

  return (
    <div className="metrics-panel">
      <div className="metrics-header">
        <div className="metrics-title">
          <Layers size={13} className="metrics-title-icon" />
          <span>Benchmark Latency</span>
        </div>
        <span className={`metrics-badge mode-${memory_mode}`}>
          {memory_mode.toUpperCase()}
        </span>
      </div>

      <div className="metrics-grid">
        <div className="metric-card metric-retrieval">
          <div className="metric-icon-wrap">
            <Search size={14} />
          </div>
          <div className="metric-info">
            <span className="metric-label">Retrieval</span>
            <span className="metric-value">
              {retrieval_ms.toFixed(2)}
              <small>ms</small>
            </span>
          </div>
        </div>

        <div className="metric-card metric-llm">
          <div className="metric-icon-wrap">
            <Cpu size={14} />
          </div>
          <div className="metric-info">
            <span className="metric-label">LLM Gen</span>
            <span className="metric-value">
              {llm_ms.toFixed(2)}
              <small>ms</small>
            </span>
          </div>
        </div>

        <div className="metric-card metric-total">
          <div className="metric-icon-wrap">
            <Zap size={14} />
          </div>
          <div className="metric-info">
            <span className="metric-label">Total Time</span>
            <span className="metric-value">
              {total_ms.toFixed(2)}
              <small>ms</small>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

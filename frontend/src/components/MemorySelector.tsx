import React, { useState } from 'react';
import { Database, Cpu, Brain, Ban, Info, CheckCircle2 } from 'lucide-react';
import type { MemoryMode } from '../types/api';
import './MemorySelector.css';

interface MemorySelectorProps {
  backendMode: MemoryMode;
  disabled?: boolean;
}

interface ModeOption {
  id: MemoryMode;
  label: string;
  badge: string;
  description: string;
  icon: React.ReactNode;
}

const MODES: ModeOption[] = [
  {
    id: 'none',
    label: 'None',
    badge: 'Baseline',
    description: 'In-session sliding window only (12 turns)',
    icon: <Ban size={14} />,
  },
  {
    id: 'sqlite',
    label: 'SQLite',
    badge: 'Member 1',
    description: 'Word-intersection keyword matching',
    icon: <Database size={14} />,
  },
  {
    id: 'rag',
    label: 'RAG',
    badge: 'Member 2',
    description: 'MiniLM embeddings + Cosine similarity',
    icon: <Cpu size={14} />,
  },
  {
    id: 'okf',
    label: 'OKF',
    badge: 'Member 3',
    description: 'Open Knowledge Format structured memory',
    icon: <Brain size={14} />,
  },
];

export const MemorySelector: React.FC<MemorySelectorProps> = ({
  backendMode,
  disabled = false,
}) => {
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const handleModeClick = (modeId: MemoryMode) => {
    if (modeId === backendMode) {
      setInfoNotice(null);
      return;
    }

    setInfoNotice(
      `Backend is currently running in '${backendMode.toUpperCase()}' mode. The memory mode is controlled by the server environment variable 'MEMORY_MODE' (e.g., $env:MEMORY_MODE='${modeId}'; uvicorn app.main:app).`
    );

    // Auto-dismiss after 6 seconds
    setTimeout(() => {
      setInfoNotice(null);
    }, 6000);
  };

  return (
    <div className="memory-selector-container">
      <div className="memory-selector">
        <div className="selector-label">
          <span>Backend Memory Engine:</span>
        </div>
        <div className="selector-tabs" role="radiogroup" aria-label="Backend Memory Mode">
          {MODES.map((mode) => {
            const isBackendActive = backendMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={isBackendActive}
                className={`mode-tab ${isBackendActive ? 'tab-active' : 'tab-inactive'} tab-${mode.id}`}
                onClick={() => handleModeClick(mode.id)}
                disabled={disabled}
                title={
                  isBackendActive
                    ? `${mode.label} is currently ACTIVE on the backend.`
                    : `${mode.label}: Start backend with MEMORY_MODE=${mode.id} to activate.`
                }
              >
                <span className="mode-tab-icon">{mode.icon}</span>
                <span className="mode-tab-label">{mode.label}</span>
                {isBackendActive ? (
                  <span className="mode-tab-badge active-badge">
                    <CheckCircle2 size={10} /> Active
                  </span>
                ) : (
                  <span className="mode-tab-badge">{mode.badge}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {infoNotice && (
        <div className="mode-info-notice" role="alert">
          <Info size={14} className="notice-icon" />
          <span>{infoNotice}</span>
          <button
            type="button"
            className="notice-close"
            onClick={() => setInfoNotice(null)}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};

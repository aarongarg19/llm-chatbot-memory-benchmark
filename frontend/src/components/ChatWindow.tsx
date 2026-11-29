import React, { useRef, useEffect } from 'react';
import {
  Brain,
  Sparkles,
  Bot,
  XCircle,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import type { ChatMessage as ChatMessageType, MemoryMode, HealthStatus } from '../types/api';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { MemorySelector } from './MemorySelector';
import './ChatWindow.css';

interface ChatWindowProps {
  messages: ChatMessageType[];
  isLoading: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onSendMessage: (message: string) => void;
  backendMode: MemoryMode;
  llmModel: string;
  userId: string;
  backendStatus: HealthStatus['status'];
  activeConversationId: string | null;
  onCheckHealth: () => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  messages,
  isLoading,
  errorMessage,
  onClearError,
  onSendMessage,
  backendMode,
  llmModel,
  userId,
  backendStatus,
  activeConversationId,
  onCheckHealth,
}) => {
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const samplePrompts = [
    { title: 'Store Preference', prompt: 'My favorite language is Python.' },
    { title: 'Store Location', prompt: 'I live in Bangalore.' },
    { title: 'Test Recall', prompt: 'Where do I live and what is my favorite language?' },
    { title: 'Store Identity', prompt: 'My name is Rahul and I study AI.' },
  ];

  return (
    <main className="chat-window">
      {/* Top Header Bar */}
      <header className="chat-header">
        <div className="header-left">
          <div className="header-title-wrap">
            <h1 className="header-title">LLM Memory Benchmark</h1>
            <div className="header-sub">
              <span>Model: <strong>{llmModel || 'qwen2.5:3b'}</strong></span>
              <span className="dot-sep">•</span>
              <span>Backend Engine:</span>
              <span className={`engine-badge mode-${backendMode}`}>
                {backendMode.toUpperCase()}
              </span>
              {activeConversationId && (
                <>
                  <span className="dot-sep">•</span>
                  <span className="conversation-pill" title={activeConversationId}>
                    ID: {activeConversationId.slice(0, 8)}...
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="header-right">
          {/* Backend Health Status with Refresh button */}
          <button
            type="button"
            className={`status-indicator status-${backendStatus}`}
            onClick={onCheckHealth}
            title="Click to re-check backend status"
          >
            {backendStatus === 'healthy' ? (
              <>
                <span className="status-dot healthy-pulse" />
                <span className="status-text">Backend Online</span>
              </>
            ) : backendStatus === 'checking' ? (
              <>
                <RefreshCw size={12} className="spin-icon" />
                <span className="status-text">Connecting...</span>
              </>
            ) : (
              <>
                <XCircle size={14} className="status-error-icon" />
                <span className="status-text">Offline (Retry)</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Memory Mode Selection Bar */}
      <div className="mode-selection-bar">
        <MemorySelector backendMode={backendMode} disabled={isLoading} />
        <div className="user-context-pill">
          <span>Active User ID:</span>
          <strong>{userId || 'None'}</strong>
        </div>
      </div>

      {/* Optional Top Error Alert Banner */}
      {errorMessage && (
        <div className="chat-error-banner" role="alert">
          <AlertTriangle size={16} className="banner-alert-icon" />
          <div className="banner-text">
            <strong>Error:</strong> {errorMessage}
          </div>
          <button
            type="button"
            className="banner-close-btn"
            onClick={onClearError}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {/* Main Conversation Scroll Area */}
      <div className="chat-scroll-area">
        {messages.length === 0 ? (
          <div className="welcome-screen">
            <div className="welcome-glow-orb" />
            <div className="welcome-hero-card">
              <div className="welcome-icon-wrap">
                <Brain size={36} className="welcome-icon" />
              </div>

              <h2>Conversational Memory Benchmark</h2>
              <p className="welcome-description">
                A quantitative testbed benchmarking <strong>Retrieval-Augmented Generation (RAG)</strong> vs.{' '}
                <strong>Open Knowledge Format (OKF)</strong> structured memory against baseline models.
              </p>

              <div className="welcome-features-grid">
                <div className={`feature-card ${backendMode === 'none' ? 'active-engine-card' : ''}`}>
                  <div className="feature-header">
                    <span className="mode-tag none-tag">None</span>
                    <h4>Stateless Baseline</h4>
                    {backendMode === 'none' && <span className="active-tag-pill">ACTIVE</span>}
                  </div>
                  <p>In-session sliding window history (12 turns). Zero long-term persistence.</p>
                </div>

                <div className={`feature-card ${backendMode === 'sqlite' ? 'active-engine-card' : ''}`}>
                  <div className="feature-header">
                    <span className="mode-tag sqlite-tag">SQLite</span>
                    <h4>Keyword Matching</h4>
                    {backendMode === 'sqlite' && <span className="active-tag-pill">ACTIVE</span>}
                  </div>
                  <p>Member 1's baseline word intersection lookup stored in relational SQLite.</p>
                </div>

                <div className={`feature-card ${backendMode === 'rag' ? 'active-engine-card' : ''}`}>
                  <div className="feature-header">
                    <span className="mode-tag rag-tag">RAG</span>
                    <h4>Vector Embeddings</h4>
                    {backendMode === 'rag' && <span className="active-tag-pill">ACTIVE</span>}
                  </div>
                  <p>Member 2's MiniLM embeddings with cosine similarity search in SQLite.</p>
                </div>

                <div className={`feature-card ${backendMode === 'okf' ? 'active-engine-card' : ''}`}>
                  <div className="feature-header">
                    <span className="mode-tag okf-tag">OKF</span>
                    <h4>Structured Memory</h4>
                    {backendMode === 'okf' && <span className="active-tag-pill">ACTIVE</span>}
                  </div>
                  <p>Member 3's Open Knowledge Format: attribute-aware updating & stopword ranking.</p>
                </div>
              </div>

              <div className="sample-prompts-section">
                <div className="sample-heading">
                  <Sparkles size={14} />
                  <span>Click to test memory statements:</span>
                </div>
                <div className="sample-grid">
                  {samplePrompts.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="sample-prompt-btn"
                      onClick={() => onSendMessage(item.prompt)}
                      disabled={isLoading}
                    >
                      <div className="sample-prompt-text">
                        <span className="sample-title">{item.title}</span>
                        <span className="sample-quote">"{item.prompt}"</span>
                      </div>
                      <ArrowRight size={14} className="sample-arrow" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="messages-container">
            {messages.map((message) => (
              <ChatMessage key={message.id} message={message} />
            ))}

            {/* AI Typing/Loading Indicator */}
            {isLoading && (
              <div className="message-row assistant-row">
                <div className="message-wrapper">
                  <div className="message-avatar">
                    <div className="avatar bot-avatar loading-avatar">
                      <Bot size={16} />
                    </div>
                  </div>
                  <div className="message-body">
                    <div className="message-meta">
                      <span className="message-author">Benchmark Assistant</span>
                      <span className="message-time">Evaluating memory...</span>
                    </div>
                    <div className="message-bubble assistant-bubble loading-bubble">
                      <div className="typing-dots">
                        <span className="dot dot-1" />
                        <span className="dot dot-2" />
                        <span className="dot dot-3" />
                      </div>
                      <span className="loading-text">
                        Retrieving via <strong>{backendMode.toUpperCase()}</strong> & generating response with {llmModel}...
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Message Input Anchor */}
      <footer className="chat-footer">
        <ChatInput
          onSendMessage={onSendMessage}
          disabled={isLoading || backendStatus === 'offline'}
          placeholder={
            backendStatus === 'offline'
              ? 'Backend is offline. Ensure FastAPI is running on http://127.0.0.1:8000...'
              : "Ask a question, or state a fact (e.g. 'I live in Bangalore')..."
          }
        />
      </footer>
    </main>
  );
};

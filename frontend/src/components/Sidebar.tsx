import React from 'react';
import {
  Brain,
  Plus,
  MessageSquare,
  User,
  BarChart3,
  Bot,
  Trash2,
  Clock,
  Sparkles,
} from 'lucide-react';
import type { Conversation, MemoryMode } from '../types/api';
import './Sidebar.css';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  userId: string;
  onChangeUserId: (newUserId: string) => void;
  activeView: 'chat' | 'benchmark';
  onSelectView: (view: 'chat' | 'benchmark') => void;
  backendMode: MemoryMode;
  llmModel: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  userId,
  onChangeUserId,
  activeView,
  onSelectView,
  backendMode,
  llmModel,
}) => {
  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <div className="logo-icon-wrap">
            <Brain size={22} className="brand-icon" />
          </div>
          <div className="brand-text">
            <h2>Memory Benchmark</h2>
            <span className="brand-sub">LLM Chatbot Evaluation</span>
          </div>
        </div>
      </div>

      {/* New Chat Action */}
      <div className="sidebar-actions">
        <button
          type="button"
          className="new-chat-btn"
          onClick={onNewChat}
          title="Start a new conversation session"
        >
          <Plus size={16} />
          <span>New Chat</span>
        </button>
      </div>

      {/* User Context Configuration */}
      <div className="sidebar-user-section">
        <div className="user-field-label">
          <User size={13} />
          <span>Evaluation User ID</span>
        </div>
        <div className="user-input-wrap">
          <input
            type="text"
            value={userId}
            onChange={(e) => onChangeUserId(e.target.value.trim())}
            placeholder="e.g. user_a"
            className="user-id-input"
            title="User ID isolates long-term memories between users in the backend"
          />
          <span className="user-status-pill">Active</span>
        </div>
        <p className="user-hint">
          Memories are scoped strictly by User ID in backend storage.
        </p>
      </div>

      {/* Navigation View Switcher */}
      <div className="sidebar-nav">
        <div className="nav-heading">Views</div>
        <button
          type="button"
          className={`nav-item ${activeView === 'chat' ? 'nav-active' : ''}`}
          onClick={() => onSelectView('chat')}
        >
          <Bot size={16} />
          <span>Chat Evaluation</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeView === 'benchmark' ? 'nav-active' : ''}`}
          onClick={() => onSelectView('benchmark')}
        >
          <BarChart3 size={16} />
          <span>Benchmark Metrics</span>
          <span className="nav-badge">Live</span>
        </button>
      </div>

      {/* Conversation History List */}
      <div className="sidebar-history">
        <div className="history-heading">
          <Clock size={13} />
          <span>Conversation History ({conversations.length})</span>
        </div>

        <div className="history-list">
          {conversations.length === 0 ? (
            <div className="history-empty">
              <MessageSquare size={20} className="empty-icon" />
              <p>No conversations yet</p>
              <span>Send a message to begin</span>
            </div>
          ) : (
            conversations.map((conv) => {
              const isActive = activeConversationId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`history-item ${isActive ? 'history-active' : ''}`}
                  onClick={() => onSelectConversation(conv.id)}
                >
                  <MessageSquare size={14} className="history-item-icon" />
                  <div className="history-item-info">
                    <span className="history-title">{conv.title}</span>
                    <span className="history-date">
                      {conv.createdAt} • {conv.messageCount} msgs
                    </span>
                  </div>
                  <button
                    type="button"
                    className="history-delete-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteConversation(conv.id);
                    }}
                    title="Delete conversation from history"
                    aria-label="Delete conversation"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer System Specs */}
      <div className="sidebar-footer">
        <div className="footer-spec">
          <Sparkles size={12} className="footer-sparkle" />
          <span>Model: <strong>{llmModel || 'qwen2.5:3b'}</strong></span>
        </div>
        <div className="footer-mode">
          <span>Active Engine:</span>
          <span className={`footer-mode-pill mode-${backendMode}`}>
            {backendMode.toUpperCase()}
          </span>
        </div>
      </div>
    </aside>
  );
};

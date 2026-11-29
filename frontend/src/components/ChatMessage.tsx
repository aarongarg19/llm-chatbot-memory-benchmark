import React from 'react';
import { Bot, User, Copy, Check, AlertCircle } from 'lucide-react';
import type { ChatMessage as ChatMessageType } from '../types/api';
import { MetricsPanel } from './MetricsPanel';
import './ChatMessage.css';

interface ChatMessageProps {
  message: ChatMessageType;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({ message }) => {
  const [copied, setCopied] = React.useState(false);
  const isUser = message.role === 'user';
  const isError = Boolean(message.isError);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`message-row ${isUser ? 'user-row' : 'assistant-row'} ${isError ? 'error-row' : ''}`}>
      <div className="message-wrapper">
        <div className="message-avatar">
          {isUser ? (
            <div className="avatar user-avatar">
              <User size={16} />
            </div>
          ) : isError ? (
            <div className="avatar error-avatar">
              <AlertCircle size={16} />
            </div>
          ) : (
            <div className="avatar bot-avatar">
              <Bot size={16} />
            </div>
          )}
        </div>

        <div className="message-body">
          <div className="message-meta">
            <span className="message-author">
              {isUser ? 'You' : isError ? 'System Error' : 'Benchmark Assistant'}
            </span>
            <span className="message-time">{message.timestamp}</span>
            <button
              type="button"
              className="copy-btn"
              onClick={handleCopy}
              title="Copy text"
              aria-label="Copy text"
            >
              {copied ? <Check size={12} className="copied-icon" /> : <Copy size={12} />}
            </button>
          </div>

          <div
            className={`message-bubble ${
              isUser ? 'user-bubble' : isError ? 'error-bubble' : 'assistant-bubble'
            }`}
          >
            <p className="message-text">{message.content}</p>
          </div>

          {!isUser && !isError && message.metrics && (
            <MetricsPanel metrics={message.metrics} />
          )}
        </div>
      </div>
    </div>
  );
};

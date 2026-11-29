import { useState, useEffect, useCallback } from 'react';
import type { ChatMessage, Conversation, MemoryMode, HealthStatus } from './types/api';
import { apiService, ApiError } from './services/api';
import { Sidebar } from './components/Sidebar';
import { ChatWindow } from './components/ChatWindow';
import { BenchmarkDashboard } from './components/BenchmarkDashboard';
import './App.css';

const STORAGE_KEY_USER_ID = 'llm_benchmark_user_id';
const STORAGE_KEY_CONVERSATIONS = 'llm_benchmark_conversations';

export function App() {
  // 1. Persistent User ID (Requirement 12)
  const [userId, setUserId] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_USER_ID) || 'user_a';
  });

  // 2. Real Backend Health & Mode State (Requirement 3 & 11)
  const [backendStatus, setBackendStatus] = useState<HealthStatus['status']>('checking');
  const [backendMode, setBackendMode] = useState<MemoryMode>('none');
  const [llmModel, setLlmModel] = useState<string>('qwen2.5:3b');

  // 3. Navigation View
  const [activeView, setActiveView] = useState<'chat' | 'benchmark'>('chat');

  // 4. Conversation Sessions & History (Requirement 5 & 6)
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CONVERSATIONS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync User ID to localStorage
  const handleUserIdChange = (newUserId: string) => {
    const cleaned = newUserId.trim();
    setUserId(cleaned);
    localStorage.setItem(STORAGE_KEY_USER_ID, cleaned);
  };

  // Sync Conversations list to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CONVERSATIONS, JSON.stringify(conversations));
    } catch (err) {
      console.error('Failed to persist conversations to localStorage:', err);
    }
  }, [conversations]);

  // Fetch GET /health on app startup (Requirement 3)
  const checkHealth = useCallback(async () => {
    try {
      const health = await apiService.checkHealth();
      setBackendStatus('healthy');
      setBackendMode(health.memory_mode);
      if (health.llm_model) {
        setLlmModel(health.llm_model);
      }
    } catch (err: unknown) {
      setBackendStatus('offline');
      const msg = err instanceof ApiError ? err.message : 'Backend server is not reachable.';
      console.warn('Backend health check error:', msg);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    apiService
      .checkHealth()
      .then((health) => {
        if (!isMounted) return;
        setBackendStatus('healthy');
        setBackendMode(health.memory_mode);
        if (health.llm_model) {
          setLlmModel(health.llm_model);
        }
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        setBackendStatus('offline');
        const msg = err instanceof ApiError ? err.message : 'Backend server is not reachable.';
        console.warn('Backend health check error:', msg);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleManualCheckHealth = () => {
    setBackendStatus('checking');
    checkHealth();
  };

  // Start a fresh conversation session (Requirement 5)
  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setErrorMessage(null);
    setIsLoading(false);
  };

  // Switch to an existing conversation by loading messages from GET /conversations/{id}/messages (Requirement 6)
  const handleSelectConversation = async (conversationId: string) => {
    if (conversationId === activeConversationId && messages.length > 0) {
      return;
    }

    setActiveConversationId(conversationId);
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const response = await apiService.getConversationMessages(conversationId);
      const loadedMessages: ChatMessage[] = response.messages.map((item, index) => {
        let timeStr = '';
        if (item.created_at) {
          try {
            timeStr = new Date(item.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
          } catch {
            timeStr = item.created_at;
          }
        }

        return {
          id: `${conversationId}-${index}`,
          role: item.role,
          content: item.content,
          timestamp: timeStr,
        };
      });

      setMessages(loadedMessages);
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load conversation history.';
      setErrorMessage(msg);
      setMessages([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Delete a conversation from the history list
  const handleDeleteConversation = (conversationId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    if (activeConversationId === conversationId) {
      handleNewChat();
    }
  };

  // Send message via POST /chat with real API and metrics (Requirements 4, 5, 7, 8, 9)
  const handleSendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    setErrorMessage(null);

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // 1. Optimistic User message in UI
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: timeStr,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      // 2. Real POST /chat call with message, user_id, and conversation_id
      const response = await apiService.sendMessage({
        message: trimmed,
        user_id: userId || undefined,
        conversation_id: activeConversationId || undefined,
      });

      const returnedConvId = response.conversation_id;

      // 3. Save and reuse returned conversation_id
      if (!activeConversationId || activeConversationId !== returnedConvId) {
        setActiveConversationId(returnedConvId);
      }

      // 4. Update or add conversation in history list
      setConversations((prev) => {
        const existingIndex = prev.findIndex((c) => c.id === returnedConvId);
        const titleSnippet = trimmed.length > 35 ? `${trimmed.slice(0, 35)}...` : trimmed;

        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            updatedAt: timeStr,
            messageCount: updated[existingIndex].messageCount + 2,
          };
          return updated;
        } else {
          const newConv: Conversation = {
            id: returnedConvId,
            title: titleSnippet,
            createdAt: timeStr,
            updatedAt: timeStr,
            messageCount: 2,
            memoryMode: response.memory_mode,
          };
          return [newConv, ...prev];
        }
      });

      // 5. Append the real AI assistant response with actual latency metrics (Requirements 7 & 8)
      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        metrics: {
          retrieval_ms: response.retrieval_ms,
          llm_ms: response.llm_ms,
          total_ms: response.total_ms,
          memory_mode: response.memory_mode,
        },
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : 'Failed to generate response.';

      setErrorMessage(msg);

      // Append meaningful error message to conversation feed
      const errorMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: `⚠️ ${msg}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isError: true,
      };

      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-layout">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        userId={userId}
        onChangeUserId={handleUserIdChange}
        activeView={activeView}
        onSelectView={setActiveView}
        backendMode={backendMode}
        llmModel={llmModel}
      />

      {activeView === 'benchmark' ? (
        <BenchmarkDashboard
          backendMode={backendMode}
          onBackToChat={() => setActiveView('chat')}
        />
      ) : (
        <ChatWindow
          messages={messages}
          isLoading={isLoading}
          errorMessage={errorMessage}
          onClearError={() => setErrorMessage(null)}
          onSendMessage={handleSendMessage}
          backendMode={backendMode}
          llmModel={llmModel}
          userId={userId}
          backendStatus={backendStatus}
          activeConversationId={activeConversationId}
          onCheckHealth={handleManualCheckHealth}
        />
      )}
    </div>
  );
}

export default App;

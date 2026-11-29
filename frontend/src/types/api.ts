export type MemoryMode = 'none' | 'sqlite' | 'rag' | 'okf';

export interface MessageMetrics {
  retrieval_ms: number;
  llm_ms: number;
  total_ms: number;
  memory_mode: MemoryMode;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  metrics?: MessageMetrics;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  memoryMode: MemoryMode;
}

export interface HealthStatus {
  status: 'healthy' | 'offline' | 'checking';
  memory_mode: MemoryMode;
  llm_model: string;
}

export interface ChatRequest {
  message: string;
  conversation_id?: string | null;
  user_id?: string | null;
}

export interface ChatResponse {
  conversation_id: string;
  reply: string;
  memory_mode: MemoryMode;
  retrieval_ms: number;
  llm_ms: number;
  total_ms: number;
}

export interface BackendMessage {
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
}

export interface MessageResponse {
  conversation_id: string;
  messages: BackendMessage[];
}

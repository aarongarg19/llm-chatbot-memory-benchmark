import type { ChatRequest, ChatResponse, HealthStatus, MessageResponse } from '../types/api';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string) || 'http://127.0.0.1:8000';

export class ApiError extends Error {
  status?: number;
  detail?: string;

  constructor(message: string, status?: number, detail?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

/**
 * Real API service connected to the FastAPI backend.
 */
export const apiService = {
  /**
   * Fetch GET /health to check backend connection status, active memory mode, and LLM model.
   */
  async checkHealth(): Promise<HealthStatus> {
    try {
      const response = await fetch(`${API_BASE_URL}/health`);
      if (!response.ok) {
        throw new ApiError(`Health check failed with status ${response.status}`, response.status);
      }
      return await response.json();
    } catch (err: unknown) {
      if (err instanceof ApiError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new ApiError(
        `Unable to reach backend at ${API_BASE_URL}. Ensure FastAPI server is running.`,
        0,
        message
      );
    }
  },

  /**
   * Send a chat message via POST /chat.
   * Sends message, user_id, and conversation_id when available.
   */
  async sendMessage(payload: ChatRequest): Promise<ChatResponse> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: payload.message,
          conversation_id: payload.conversation_id || undefined,
          user_id: payload.user_id || undefined,
        }),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ApiError(
        `Network error: Failed to connect to ${API_BASE_URL}. Check your server connection.`,
        0,
        message
      );
    }

    if (!response.ok) {
      let detail = '';
      try {
        const errorJson = await response.json();
        detail = errorJson.detail || JSON.stringify(errorJson);
      } catch {
        detail = response.statusText;
      }

      if (response.status === 404) {
        throw new ApiError('Conversation session not found on server.', 404, detail);
      } else if (response.status === 422) {
        throw new ApiError('Message validation error: Message cannot be empty.', 422, detail);
      } else if (response.status === 502) {
        throw new ApiError('The local LLM returned an invalid response.', 502, detail);
      } else if (response.status === 503) {
        const isOllama = detail.toLowerCase().includes('ollama');
        throw new ApiError(
          isOllama
            ? 'Ollama is unreachable. Please verify Ollama is running with qwen2.5:3b.'
            : detail || 'Service temporarily unavailable.',
          503,
          detail
        );
      } else {
        throw new ApiError(`Backend error (${response.status}): ${detail}`, response.status, detail);
      }
    }

    return await response.json();
  },

  /**
   * Retrieve conversation history messages via GET /conversations/{conversation_id}/messages.
   */
  async getConversationMessages(conversationId: string): Promise<MessageResponse> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/conversations/${conversationId}/messages`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ApiError(
        `Network error while fetching conversation history from ${API_BASE_URL}.`,
        0,
        message
      );
    }

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = await response.json();
        detail = errJson.detail || '';
      } catch {
        detail = response.statusText;
      }
      throw new ApiError(
        `Failed to retrieve conversation (${response.status}): ${detail}`,
        response.status,
        detail
      );
    }

    return await response.json();
  },
};

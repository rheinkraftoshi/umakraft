// LilyAi router client — sends chat completions to the LilyAiRouter.

import type { AppConfig } from '../../../app-runtime/config';

export type LilyMessageRole = 'system' | 'user' | 'assistant';

export interface LilyMessage {
  role: LilyMessageRole;
  content: string;
}

export interface LilyChatOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

export class LilyAiRouter {
  constructor(private cfg: AppConfig) {}

  /** Send a chat completion request to `${LILY_ROUTER_URL}/chat/completions`. */
  async chat(messages: LilyMessage[], options: LilyChatOptions = {}): Promise<string> {
    const { routerUrl, apiKey, model } = this.cfg.lily;
    if (!routerUrl) throw new Error('LILY_ROUTER_URL is missing');

    const url = `${routerUrl.replace(/\/+$/, '')}/chat/completions`;
    const body: Record<string, unknown> = {
      model: options.model ?? model,
      messages,
    };
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: options.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`lily router HTTP ${res.status}${text ? `: ${text}` : ''}`);
    }

    const json = (await res.json()) as ChatCompletionResponse;
    return json.choices?.[0]?.message?.content ?? '';
  }

  /** Convenience wrapper for a single user prompt. */
  async ask(prompt: string, options: LilyChatOptions = {}): Promise<string> {
    return this.chat([{ role: 'user', content: prompt }], options);
  }
}

export function createLilyRouter(cfg: AppConfig): LilyAiRouter {
  return new LilyAiRouter(cfg);
}

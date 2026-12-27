// Autonomous agent loop — Lily's "wake → think → act → observe" cycle.
//
// Every AGENT_WAKE_MS, the loop peeks at recent bus events queued since
// the last wake and decides whether there's something worth acting on
// (announce, summarise, flag anomalies). In v1 this is a simple
// heuristic; the router call site is marked for you to wire your
// LilyAiRouter model later.

import { AppConfig } from '../app-runtime/config';
import { EventBus } from '../app-runtime/event-bus';
import { Logger } from '../app-runtime/logger';

type WakeInput = {
  events: Array<{ name: string; at: number }>;
};

type Decision =
  | { kind: 'idle' }
  | { kind: 'announce'; text: string }
  | { kind: 'ask-lily'; prompt: string };

export class AgentLoop {
  private log = Logger('agent');
  private timer: NodeJS.Timeout | null = null;
  private since = Date.now();
  private queue: WakeInput['events'] = [];

  constructor(private cfg: AppConfig, private bus: EventBus) {
    // collect interesting events between wakes
    bus.on('uma.sync.completed', () => {
      this.queue.push({ name: 'uma.sync.completed', at: Date.now() });
    });
  }

  start(): void {
    this.log.info('agent waking every %d ms', this.cfg.agentWakeMs);
    this.timer = setInterval(() => void this.wake(), this.cfg.agentWakeMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async wake(): Promise<void> {
    const events = this.queue;
    this.queue = [];
    this.since = Date.now();

    const decision = this.think({ events });
    switch (decision.kind) {
      case 'idle':
        break;
      case 'announce':
        await this.act(decision.text);
        break;
      case 'ask-lily':
        await this.askLily(decision.prompt);
        break;
    }
  }

  /** Heuristic: if a sync just landed with new data, consider telling the owner. */
  private think(input: WakeInput): Decision {
    const syncs = input.events.filter((e) => e.name === 'uma.sync.completed');
    if (syncs.length >= 3) {
      return {
        kind: 'announce',
        text: `🔔 *Anomaly?* ${syncs.length} sync events in one window — maybe cache TTL is too low? (｡•̀ᴗ-)✧`,
      };
    }
    if (syncs.length === 1 && !this.cfg.lily.routerUrl.includes('localhost:0')) {
      // optional: have Lily summarise the batch for you
      return { kind: 'idle' };
    }
    return { kind: 'idle' };
  }

  /** Side-effect hook — currently just logs; replace with Discord post. */
  private async act(text: string): Promise<void> {
    this.log.info('acting: %s', text);
    // TODO: forward to DiscordGateway via bus when that adapter is ready.
  }

  /**
   * Call your LilyAiRouter for a chat completion.
   * Endpoint shape mirrors your router's OpenAI-compatible /chat/completions.
   */
  private async askLily(prompt: string): Promise<string> {
    const { routerUrl, apiKey, model } = this.cfg.lily;
    const res = await fetch(`${routerUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`lily router HTTP ${res.status}`);
    const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
    return json.choices[0]?.message.content ?? '';
  }
}

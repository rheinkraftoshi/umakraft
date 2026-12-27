// Tiny in-process event bus — modules publish/subscribe typed events
// so no module needs to know about the others.

export type UmaSyncCompletedPayload = {
  batch: Array<{ name: string }>;
};

export type EventMap = {
  'uma.sync.completed': UmaSyncCompletedPayload;
  [event: string]: unknown;
};

type Handler<T> = (payload: T) => void | Promise<void>;

export class EventBus {
  private handlers = new Map<string, Set<Handler<unknown>>>();

  on<K extends keyof EventMap>(event: K, fn: Handler<EventMap[K]>): void {
    let set = this.handlers.get(event as string);
    if (!set) {
      set = new Set();
      this.handlers.set(event as string, set);
    }
    set.add((payload) => fn(payload as EventMap[K]));
  }

  async emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): Promise<void> {
    const set = this.handlers.get(event as string);
    if (!set) return;
    for (const fn of set) {
      try {
        await fn(payload);
      } catch (err) {
        console.error(`[bus] handler for "${String(event)}" threw:`, err);
      }
    }
  }
}

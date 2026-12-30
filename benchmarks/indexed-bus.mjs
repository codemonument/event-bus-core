import { EventBus } from "../packages/core/lib/event-bus/event-bus.ts";

// Experiment only. Reuse the production FIFO and once implementation.
// A prototype lookup cannot observe every change to instanceof during dispatch.
export class IndexedBus extends EventBus {
  buckets = new Map();
  order = 0;

  constructor(options = {}) {
    super(options);
    super.subscribe((event) => {
      const snapshot = [];
      const collect = (key) => {
        const bucket = this.buckets.get(key);
        if (bucket) for (const entry of bucket) snapshot.push(entry);
      };
      collect(null); // Raw subscriptions and nonstandard instanceof checks.
      for (let p = Object.getPrototypeOf(event); p; p = Object.getPrototypeOf(p)) collect(p);
      snapshot.sort((a, b) => a.order - b.order);
      for (const entry of snapshot) {
        if (!entry.active) continue;
        try {
          const { listener } = entry;
          listener(event);
        } catch (error) {
          try {
            if (options.onListenerError) {
              try {
                options.onListenerError(error, event);
              } catch (handlerError) {
                console.error("Channel error handler failed", handlerError, error);
              }
            } else console.error("Channel listener failed", error);
          } catch {
            // Keep delivering even when logging fails.
          }
        }
      }
    });
  }

  subscribe(listener, options) {
    return this.add(null, listener, options);
  }

  on(type, listener, options) {
    const key =
      type[Symbol.hasInstance] === Function.prototype[Symbol.hasInstance]
        ? (type.prototype ?? null)
        : null;
    return this.add(
      key,
      (event) => {
        if (event instanceof type) listener(event.payload);
      },
      options,
    );
  }

  add(key, listener, { signal } = {}) {
    if (signal?.aborted) return () => {};
    let bucket = this.buckets.get(key);
    if (!bucket) this.buckets.set(key, (bucket = new Set()));
    const entry = { order: this.order++, listener, active: true };
    bucket.add(entry);
    const off = () => {
      if (!entry.active) return;
      entry.active = false;
      bucket.delete(entry);
      if (!bucket.size) this.buckets.delete(key);
      signal?.removeEventListener("abort", off);
    };
    signal?.addEventListener("abort", off, { once: true });
    return off;
  }
}

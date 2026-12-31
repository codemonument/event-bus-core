// Standalone experiment. Keep a single ordered source of truth for listenerCount.
// Avoid invoking custom Symbol.hasInstance getters during index construction.
function keyFor(type) {
  if (!type) return null;
  try {
    for (let ctor = type; ctor; ctor = Object.getPrototypeOf(ctor)) {
      const descriptor = Object.getOwnPropertyDescriptor(ctor, Symbol.hasInstance);
      if (descriptor) {
        if (descriptor.value !== Function.prototype[Symbol.hasInstance]) return null;
        const key = Object.getOwnPropertyDescriptor(type, "prototype")?.value;
        return key instanceof Object ? key : null;
      }
    }
  } catch {
    // Exotic constructors still get their ordinary instanceof check at delivery.
  }
  return null;
}

export class AdaptiveBus {
  entries = new Set();
  queue = [];
  order = 0;
  buckets;

  constructor(options = {}) {
    this.options = options;
  }

  subscribe(listener, options) {
    return this.add(null, listener, options);
  }

  on(type, listener, options) {
    return this.add(
      type,
      (event) => {
        if (event instanceof type) listener(event.payload);
      },
      options,
    );
  }

  once(type, listener, options) {
    const off = this.on(
      type,
      (payload) => {
        off();
        listener(payload);
      },
      options,
    );
    return off;
  }

  index(entry) {
    const key = keyFor(entry.type);
    entry.key = key;
    let bucket = this.buckets.get(key);
    if (!bucket) this.buckets.set(key, (bucket = new Set()));
    bucket.add(entry);
  }

  add(type, listener, { signal } = {}) {
    if (signal?.aborted) return () => {};
    const entry = { type, listener, order: this.order++, key: null, active: true };
    this.entries.add(entry);
    if (this.buckets) this.index(entry);
    const off = () => {
      if (!this.entries.delete(entry)) return;
      entry.active = false;
      if (this.buckets) {
        const bucket = this.buckets.get(entry.key);
        bucket.delete(entry);
        if (!bucket.size) this.buckets.delete(entry.key);
        if (this.entries.size < 8) this.buckets = undefined;
      }
      signal?.removeEventListener("abort", off);
    };
    signal?.addEventListener("abort", off, { once: true });
    return off;
  }

  candidates(event) {
    if (!this.buckets && this.entries.size >= 16) {
      this.buckets = new Map();
      for (const entry of this.entries) this.index(entry);
    }
    const buckets = this.buckets;
    if (!buckets || buckets.size - Number(buckets.has(null)) < 16) return this.entries;
    const matches = [];
    let proto = event;
    try {
      do {
        proto = Object.getPrototypeOf(proto);
        const bucket = buckets.get(proto);
        if (bucket) for (const entry of bucket) matches.push(entry);
      } while (proto);
    } catch {
      return this.entries;
    }
    return matches.sort((a, b) => a.order - b.order);
  }

  emit(event) {
    if (!this.entries.size && !this.queue.length) return;
    if (this.queue.push(event) > 1) return;
    try {
      for (const current of this.queue) {
        // Set iterators visit later additions. Stop at this event's registration boundary.
        const limit = this.order;
        for (const entry of this.candidates(current)) {
          if (entry.order >= limit) break;
          if (!entry.active) continue;
          try {
            const { listener } = entry;
            listener(current);
          } catch (error) {
            try {
              if (this.options.onListenerError) {
                try {
                  this.options.onListenerError(error, current);
                } catch (handlerError) {
                  console.error("Channel error handler failed", handlerError, error);
                }
              } else console.error("Channel listener failed", error);
            } catch {
              // Keep delivering even when logging fails.
            }
          }
        }
      }
    } finally {
      this.queue.length = 0;
    }
  }
}

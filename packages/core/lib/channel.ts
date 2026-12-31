import type { Subscribable } from "./subscribable.ts";

export interface Channel<T> extends Subscribable<T> {
  emit(value: T): void;
  /** Count active registrations, including repeated subscriptions of the same callback. */
  listenerCount(): number;
}

export interface ChannelOptions<T> {
  onListenerError?: (error: unknown, value: T) => void;
}

export function createChannel<T>(options: ChannelOptions<T> = {}): Channel<T> {
  const listeners = new Set<(value: T) => void>();
  const queue: T[] = [];

  function reportError(error: unknown, value: T) {
    try {
      if (options.onListenerError) {
        try {
          options.onListenerError(error, value);
        } catch (handlerError) {
          console.error("Channel error handler failed", handlerError, error);
        }
      } else {
        console.error("Channel listener failed", error);
      }
    } catch {
      // Even a failing console must not interrupt delivery.
    }
  }

  return {
    listenerCount() {
      return listeners.size;
    },

    subscribe(listener, { signal } = {}) {
      if (signal?.aborted) return () => {};

      // Each registration has its own identity, even for the same listener.
      const registration = (value: T) => listener(value);
      listeners.add(registration);
      function off() {
        if (listeners.delete(registration)) signal?.removeEventListener("abort", off);
      }
      signal?.addEventListener("abort", off, { once: true });
      return off;
    },

    emit(value) {
      if (!listeners.size && !queue.length) return;
      queue.push(value);
      if (queue.length > 1) return;

      try {
        // The array iterator also visits values appended by nested emits.
        for (const current of queue) {
          const snapshot = [...listeners];
          for (const listener of snapshot) {
            if (!listeners.has(listener)) continue;
            try {
              listener(current);
            } catch (error) {
              reportError(error, current);
            }
          }
        }
      } finally {
        queue.length = 0;
      }
    },
  };
}

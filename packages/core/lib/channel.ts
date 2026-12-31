import type { RoutingIndex } from "./event-bus/routing-index.ts";
import type { Subscribable, SubscribeOptions, Subscription } from "./subscribable.ts";
import { subscription } from "./subscription.ts";

export interface Channel<T> extends Subscribable<T> {
  subscribe(listener: (value: T) => void, options?: SubscribeOptions): Subscription;
  emit(value: T): void;
  /** Count active registrations, including repeated subscriptions of the same callback. */
  listenerCount(): number;
}

export interface ChannelOptions<T> {
  onListenerError?: (error: unknown, value: T) => void;
}

export function createChannel<T>(options: ChannelOptions<T> = {}): Channel<T> {
  return createRoutedChannel(options);
}

interface RoutedChannel<T> extends Channel<T> {
  subscribe(listener: (value: T) => void, options?: SubscribeOptions, type?: object): Subscription;
}

/** Internal channel with an optional snapshot selector for EventBus. */
export function createRoutedChannel<T>(
  options: ChannelOptions<T> = {},
  index?: RoutingIndex<T>,
): RoutedChannel<T> {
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

    subscribe(listener, { signal } = {}, type) {
      if (signal?.aborted) return subscription(() => {});

      // Each registration has its own identity, even for the same listener.
      const registration = (value: T) => listener(value);
      const unindex = index?.add(registration, type);
      listeners.add(registration);
      function off() {
        if (!listeners.delete(registration)) return;
        unindex?.();
        signal?.removeEventListener("abort", off);
      }
      signal?.addEventListener("abort", off, { once: true });
      return subscription(off);
    },

    emit(value) {
      if (!listeners.size && !queue.length) return;
      queue.push(value);
      if (queue.length > 1) return;

      try {
        // The array iterator also visits values appended by nested emits.
        for (const current of queue) {
          const snapshot = index?.snapshot(current) ?? [...listeners];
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

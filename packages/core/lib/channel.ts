import {
  collect,
  type Collector,
  type EmitSettledOptions,
  type SettledResult,
} from "./event-bus/settled.ts";
import type { Listener, RoutingIndex } from "./event-bus/routing-index.ts";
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
  emitSettled(value: T, options?: EmitSettledOptions): Promise<SettledResult<unknown>[]>;
  subscribe(listener: Listener<T>, options?: SubscribeOptions, type?: object): Subscription;
}

/** Internal channel with an optional snapshot selector for EventBus. */
export function createRoutedChannel<T>(
  options: ChannelOptions<T> = {},
  index?: RoutingIndex<T>,
): RoutedChannel<T> {
  const listeners = new Set<Listener<T>>();
  const queue: { value: T; collector?: Collector }[] = [];

  function reportError(error: unknown, value: T) {
    function fallback(cause: unknown) {
      try {
        console.error("Channel error handler failed", cause, error);
      } catch {
        // A failing console must not interrupt delivery.
      }
    }
    try {
      if (options.onListenerError) {
        const reported = options.onListenerError(error, value);
        void Promise.resolve(reported).catch(fallback);
      } else {
        console.error("Channel listener failed", error);
      }
    } catch (cause) {
      fallback(cause);
    }
  }

  function dispatch(value: T, collector?: Collector) {
    queue.push({ value, collector });
    if (queue.length > 1) return;
    try {
      // Visit nested emissions synchronously, even while their parents await them.
      for (const { value: current, collector: pending } of queue) {
        if (pending?.signal?.aborted) continue;
        const snapshot = index?.snapshot(current) ?? [...listeners];
        for (const listener of snapshot) {
          if (!listeners.has(listener)) continue;
          try {
            const result = listener(current, pending);
            if (result != null && (typeof result === "object" || typeof result === "function")) {
              void Promise.resolve(result).catch((error) => reportError(error, current));
            }
          } catch (error) {
            reportError(error, current);
          }
        }
        pending?.finish();
      }
    } finally {
      queue.length = 0;
    }
  }

  return {
    listenerCount() {
      return listeners.size;
    },

    subscribe(listener, { signal } = {}, type) {
      if (signal?.aborted) return subscription(() => {});

      // Each registration has its own identity, even for the same listener.
      const registration: Listener<T> = type
        ? (value, collector) => listener(value, collector)
        : (value) => listener(value);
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
      if (listeners.size || queue.length) dispatch(value);
    },
    emitSettled(value, options) {
      return collect(
        (collector) => dispatch(value, collector),
        (error) => reportError(error, value),
        options,
      );
    },
  };
}

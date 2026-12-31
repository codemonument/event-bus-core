import type {
  AnyBusEvent,
  EventBus,
  SubscribeOptions,
  Unsubscribe,
} from "@codemonument/event-bus-core";
import { TransportError, type EventCodec, type EventMessage } from "./codec.ts";

export interface TransportEndpoint<Message = EventMessage> {
  send(message: Message): void | Promise<void>;
  subscribe(
    listener: (message: unknown) => void,
    options?: SubscribeOptions & { onError?: (cause: unknown) => void },
  ): Unsubscribe;
}
export interface TransportOptions extends SubscribeOptions {
  onError?: (error: TransportError) => void;
  /** Includes the active job. Reject the newest job on overflow. */
  capacity?: number;
}
export interface ConnectionOptions extends TransportOptions {
  direction?: "send" | "receive" | "both";
}
export interface Transport {
  /** Permanently stop all connections and manual I/O. Safe to repeat. */
  dispose(): void;
  connect(endpoint: TransportEndpoint, options?: ConnectionOptions): Unsubscribe;
  subscribe(send: TransportEndpoint["send"], options?: TransportOptions): Unsubscribe;
  receive(message: unknown): Promise<void>;
}

function reporter(handler: TransportOptions["onError"]) {
  return (error: TransportError) => {
    function fallback(cause: unknown) {
      try {
        console.error("Transport error handler failed", cause, error);
      } catch {
        // Reporting must not break the queue.
      }
    }
    try {
      void Promise.resolve((handler ?? console.error)(error)).catch(fallback);
    } catch (cause) {
      fallback(cause);
    }
  };
}

function validateCapacity(capacity: number) {
  if (!Number.isSafeInteger(capacity) || capacity < 1)
    throw new RangeError("Expected positive transport capacity");
}

function queue(capacity: number, report: (error: TransportError) => void) {
  validateCapacity(capacity);
  type Job = { run: () => void | Promise<void>; done: () => void };
  const pending: Job[] = [];
  let active = false;
  async function drain() {
    active = true;
    while (pending.length) {
      const job = pending.shift()!;
      try {
        const result = job.run();
        if (result) await result;
      } finally {
        job.done();
      }
    }
    active = false;
  }
  return {
    add(run: Job["run"]): Promise<void> {
      if (pending.length + Number(active) >= capacity) {
        report(new TransportError("QUEUE_OVERFLOW"));
        return Promise.resolve();
      }
      return new Promise<void>((done) => {
        pending.push({ run, done });
        if (!active) void drain();
      });
    },
    clear() {
      for (const job of pending.splice(0)) job.done();
    },
  };
}

export function withTransport<A extends AnyBusEvent, E extends A>(
  bus: EventBus<A>,
  codec: EventCodec<E>,
  defaults: TransportOptions = {},
): Transport {
  const defaultCapacity = defaults.capacity ?? 256;
  validateCapacity(defaultCapacity);
  let disposed = false;
  const stops = new Set<Unsubscribe>();
  function scope(options: TransportOptions = {}) {
    const capacity = options.capacity ?? defaultCapacity;
    const report = reporter(options.onError ?? defaults.onError);
    const incoming = queue(capacity, report);
    const received = new WeakSet<E>();
    const controller = new AbortController();
    const { signal } = controller;
    const signals = new Set([options.signal, defaults.signal]);
    function stop() {
      if (signal.aborted) return;
      stops.delete(stop);
      for (const source of signals) source?.removeEventListener("abort", stop);
      controller.abort();
      incoming.clear();
    }
    stops.add(stop);
    for (const source of signals) {
      if (source?.aborted) {
        stop();
        break;
      }
      source?.addEventListener("abort", stop, { once: true });
    }
    function receive(message: unknown) {
      if (signal.aborted) return Promise.resolve();
      return incoming.add(async () => {
        try {
          const event = await codec.decodeAsync(message);
          if (signal.aborted) return;
          // Awaiting decode moves dispatch outside any active synchronous Core drain.
          received.add(event);
          try {
            bus.emit(event);
          } finally {
            received.delete(event);
          }
        } catch (error) {
          if (!signal.aborted)
            report(
              error instanceof TransportError
                ? error
                : new TransportError("RECEIVE_FAILED", undefined, error),
            );
        }
      });
    }
    function subscribe(send: TransportEndpoint["send"], opts: TransportOptions = {}) {
      const limit = opts.capacity ?? capacity;
      const fail = opts.onError ? reporter(opts.onError) : report;
      const outgoing = queue(limit, fail);
      if (signal.aborted || opts.signal?.aborted) return () => {};
      let closed = false;
      const off = bus.subscribe((event) => {
        if (!codec.accepts(event) || received.has(event)) return;
        let message: EventMessage;
        try {
          message = codec.encode(event);
        } catch (error) {
          fail(
            error instanceof TransportError
              ? error
              : new TransportError("SERIALIZATION_FAILED", undefined, error),
          );
          return;
        }
        function failed(error: unknown) {
          if (!closed) fail(new TransportError("SEND_FAILED", message.id, error));
        }
        if (!closed)
          void outgoing.add(() => {
            try {
              const result = send(message);
              if (result && typeof result.then === "function") return result.catch(failed);
            } catch (error) {
              failed(error);
            }
          });
      });
      function close() {
        closed = true;
        off();
        outgoing.clear();
        signal.removeEventListener("abort", close);
        opts.signal?.removeEventListener("abort", close);
      }
      signal.addEventListener("abort", close, { once: true });
      opts.signal?.addEventListener("abort", close, { once: true });
      return close;
    }
    return { signal, stop, receive, subscribe, report };
  }
  let manual: ReturnType<typeof scope> | undefined;
  return {
    dispose() {
      disposed = true;
      for (const stop of stops) stop();
      manual = undefined;
    },
    receive(message) {
      if (disposed) return Promise.resolve();
      return (manual ??= scope()).receive(message);
    },
    subscribe(send, options) {
      if (disposed || options?.signal?.aborted) return () => {};
      return (manual ??= scope()).subscribe(send, options);
    },
    connect(endpoint, options = {}) {
      if (disposed) return () => {};
      const link = scope(options);
      if (link.signal.aborted) return link.stop;
      try {
        if (options.direction !== "receive") link.subscribe((message) => endpoint.send(message));
        if (options.direction !== "send") {
          const off = endpoint.subscribe(
            (message) => {
              void link.receive(message);
            },
            {
              signal: link.signal,
              onError: (cause) =>
                link.report(new TransportError("RECEIVE_FAILED", undefined, cause)),
            },
          );
          if (link.signal.aborted) off();
          else link.signal.addEventListener("abort", off, { once: true });
        }
        return link.stop;
      } catch (error) {
        link.stop();
        throw error;
      }
    },
  };
}

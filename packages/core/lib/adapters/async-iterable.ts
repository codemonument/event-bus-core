import type { Subscribable, Unsubscribe } from "../subscribable.ts";

export interface AsyncIterableOptions {
  /** Stop all iterators using this signal and reject with its reason. */
  signal?: AbortSignal;
  /** Maximum number of unread values per iterator. Defaults to 256. */
  capacity?: number;
  /** How to handle a full buffer. Defaults to "error" (RangeError). */
  overflow?: "error" | "drop-oldest" | "drop-newest";
}

interface Reader<T> {
  resolve(result: IteratorResult<T>): void;
  reject(reason: unknown): void;
}

interface Failure {
  reason: unknown;
}

/** @internal Shared option validation and subscription lifetime for push adapters. */
export function prepareSubscription<T>(
  source: Subscribable<T>,
  { signal, capacity = 256, overflow = "error" }: AsyncIterableOptions = {},
) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    throw new RangeError("capacity must be a positive safe integer");
  }
  if (overflow !== "error" && overflow !== "drop-oldest" && overflow !== "drop-newest") {
    throw new TypeError("Unknown overflow policy");
  }

  function subscribe(
    push: (value: T, fail: (error: Failure) => void) => void,
    onClose: (error?: Failure) => void,
  ) {
    let closed = false;
    let unsubscribe: Unsubscribe | undefined;

    function close(error?: Failure) {
      if (closed) return;
      closed = true;
      signal?.removeEventListener("abort", abort);
      onClose(error);
      unsubscribe?.();
      unsubscribe = undefined;
    }

    function abort() {
      close({ reason: signal?.reason });
    }

    if (signal?.aborted) {
      abort();
    } else {
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const stop = source.subscribe((value) => {
          if (!closed) push(value, close);
        });
        // A synchronous source can overflow or abort inside subscribe().
        if (closed) stop();
        else unsubscribe = stop;
      } catch (error) {
        close();
        throw error;
      }
    }

    return close;
  }

  return { capacity, overflow, subscribe };
}

/**
 * Subscribe when each iterator is created. Readers buffer independently.
 * Use for-await-of, or call return() when finished with a manual iterator.
 */
export function toAsyncIterable<T>(
  source: Subscribable<T>,
  options?: AsyncIterableOptions,
): AsyncIterable<T> {
  const { capacity, overflow, subscribe } = prepareSubscription(source, options);
  return {
    [Symbol.asyncIterator](): AsyncIterator<T> {
      const buffer: T[] = [];
      const readers: Reader<T>[] = [];
      const done = { done: true, value: undefined } as const;
      let closed = false;
      let failure: Failure | undefined;

      const close = subscribe(push, (error) => {
        closed = true;
        buffer.length = 0;
        // A failure between reads must be visible to the next caller.
        if (!readers.length) failure = error;
        for (const reader of readers) {
          if (error) reader.reject(error.reason);
          else reader.resolve(done);
        }
        readers.length = 0;
      });

      function push(value: T, fail: (error: Failure) => void) {
        const reader = readers.shift();
        if (reader) {
          reader.resolve({ done: false, value });
          return;
        }
        if (buffer.length === capacity) {
          if (overflow === "drop-newest") return;
          if (overflow === "error") {
            fail({ reason: new RangeError(`Async iterator capacity of ${capacity} exceeded`) });
            return;
          }
          buffer.shift();
        }
        buffer.push(value);
      }

      return {
        next() {
          if (failure) {
            const { reason } = failure;
            failure = undefined;
            return Promise.reject(reason);
          }
          if (closed) return Promise.resolve(done);
          if (buffer.length) return Promise.resolve({ done: false, value: buffer.shift()! });
          return new Promise<IteratorResult<T>>((resolve, reject) => {
            readers.push({ resolve, reject });
          });
        },
        return() {
          close();
          failure = undefined;
          return Promise.resolve(done);
        },
        throw(reason) {
          close({ reason });
          failure = undefined;
          return Promise.reject(reason);
        },
      };
    },
  };
}

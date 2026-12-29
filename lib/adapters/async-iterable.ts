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

/**
 * Subscribe when each iterator is created. Readers buffer independently.
 * Use for-await-of, or call return() when finished with a manual iterator.
 */
export function toAsyncIterable<T>(
  source: Subscribable<T>,
  { signal, capacity = 256, overflow = "error" }: AsyncIterableOptions = {},
): AsyncIterable<T> {
  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    throw new RangeError("capacity must be a positive safe integer");
  }
  if (overflow !== "error" && overflow !== "drop-oldest" && overflow !== "drop-newest") {
    throw new TypeError("Unknown overflow policy");
  }

  return {
    [Symbol.asyncIterator](): AsyncIterator<T> {
      const buffer: T[] = [];
      const readers: Reader<T>[] = [];
      const done = { done: true, value: undefined } as const;
      let closed = false;
      let failure: { reason: unknown } | undefined;
      let unsubscribe: Unsubscribe | undefined;

      function close(error?: { reason: unknown }) {
        if (closed) return;
        closed = true;
        signal?.removeEventListener("abort", abort);
        buffer.length = 0;
        // A failure between reads must be visible to the next caller.
        if (!readers.length) failure = error;
        for (const reader of readers) {
          if (error) reader.reject(error.reason);
          else reader.resolve(done);
        }
        readers.length = 0;
        unsubscribe?.();
        unsubscribe = undefined;
      }

      function abort() {
        close({ reason: signal?.reason });
      }

      function push(value: T) {
        if (closed) return;
        const reader = readers.shift();
        if (reader) {
          reader.resolve({ done: false, value });
          return;
        }
        if (buffer.length === capacity) {
          if (overflow === "drop-newest") return;
          if (overflow === "error") {
            close({ reason: new RangeError(`Async iterator capacity of ${capacity} exceeded`) });
            return;
          }
          buffer.shift();
        }
        buffer.push(value);
      }

      if (signal?.aborted) {
        abort();
      } else {
        signal?.addEventListener("abort", abort, { once: true });
        try {
          const stop = source.subscribe(push);
          // A synchronous source can overflow or abort inside subscribe().
          if (closed) stop();
          else unsubscribe = stop;
        } catch (error) {
          close();
          throw error;
        }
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

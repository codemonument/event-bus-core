import type { Subscribable, Unsubscribe } from "../subscribable.ts";
import { prepareSubscription, type AsyncIterableOptions } from "./async-iterable.ts";

/** Subscribe immediately. Cancel the stream or its reader to unsubscribe. */
export function toReadableStream<T>(
  source: Subscribable<T>,
  options?: AsyncIterableOptions,
): ReadableStream<T> {
  const { capacity, overflow, subscribe } = prepareSubscription(source, options);
  // Only drop-oldest needs a custom queue. Web Streams cannot evict an enqueued chunk.
  const buffer: T[] | undefined = overflow === "drop-oldest" ? [] : undefined;
  let stop: Unsubscribe;
  let wake: (() => void) | undefined;

  // Keep start or the last pull pending while the buffer is empty. When
  // data arrives, the stream rechecks demand before calling pull again.
  // A read abandoned via releaseLock() can never reserve a stale chunk.
  function waitForSnapshot() {
    if (buffer && !buffer.length) {
      return new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  }

  return new ReadableStream<T>(
    {
      start(controller) {
        const started = waitForSnapshot();
        stop = subscribe(
          (value, fail) => {
            if (buffer) {
              if (buffer.length === capacity) buffer.shift();
              buffer.push(value);
              wake?.();
              wake = undefined;
              return;
            }
            if (controller.desiredSize === 0) {
              if (overflow === "error") {
                fail({ reason: new RangeError(`Stream capacity of ${capacity} exceeded`) });
              }
              return;
            }
            controller.enqueue(value);
          },
          (error) => {
            wake?.();
            wake = undefined;
            if (buffer) buffer.length = 0;
            if (error) controller.error(error.reason);
          },
        );
        return started;
      },
      pull(controller) {
        if (!buffer) return;
        controller.enqueue(buffer.shift()!);
        return waitForSnapshot();
      },
      cancel() {
        stop();
      },
    },
    { highWaterMark: buffer ? 0 : capacity },
  );
}

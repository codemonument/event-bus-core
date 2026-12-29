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
  let waiting = false;
  let stop: Unsubscribe;

  const stream: ReadableStream<T> = new ReadableStream<T>(
    {
      start(controller) {
        stop = subscribe(
          (value, fail) => {
            if (buffer) {
              // releaseLock() can discard a pending read without cancelling the stream.
              const deliver = waiting && stream.locked;
              waiting = false;
              if (!deliver) {
                if (buffer.length === capacity) buffer.shift();
                buffer.push(value);
                return;
              }
            } else if (controller.desiredSize === 0) {
              if (overflow === "error") {
                fail({ reason: new RangeError(`Stream capacity of ${capacity} exceeded`) });
              }
              return;
            }
            controller.enqueue(value);
          },
          (error) => {
            if (buffer) buffer.length = 0;
            if (error) controller.error(error.reason);
          },
        );
      },
      pull(controller) {
        if (!buffer) return;
        if (buffer.length) controller.enqueue(buffer.shift()!);
        else waiting = true;
      },
      cancel() {
        stop();
      },
    },
    { highWaterMark: buffer ? 0 : capacity },
  );
  return stream;
}

import type { TransportEndpoint } from "./lib/transport.ts";

/** Run on an isolated, ordered pair. Caller owns resource disposal. */
export async function checkEndpointContract(
  left: TransportEndpoint,
  right: TransportEndpoint,
  timeoutMs = 2000,
): Promise<void> {
  for (const [sender, receiver] of [
    [left, right],
    [right, left],
  ]) {
    const controller = new AbortController();
    const seen: unknown[] = [];
    const record = (message: unknown) => {
      seen.push(message);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const complete = new Promise<void>((resolve) => {
      controller.signal.addEventListener("abort", () => resolve(), { once: true });
    });
    const off = receiver.subscribe((message) => {
      record(message);
      if ((message as { id?: string })?.id === "end") controller.abort();
    });
    try {
      const removed = receiver.subscribe(record);
      removed();
      removed();
      const aborted = new AbortController();
      const cleanup = receiver.subscribe(record, { signal: aborted.signal });
      aborted.abort();
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Endpoint delivery timed out")), timeoutMs);
        });
        await Promise.race([
          timeout,
          (async () => {
            await sender.send({ id: "first", payload: 42 });
            await sender.send({ id: "second" });
            await sender.send({ id: "end" });
            await complete;
          })(),
        ]);
        const [first, second, end] = seen as { id: string; payload?: unknown }[];
        if (
          seen.length !== 3 ||
          first?.id !== "first" ||
          first.payload !== 42 ||
          second?.id !== "second" ||
          Object.hasOwn(second, "payload") ||
          end?.id !== "end"
        )
          throw new Error("Endpoint order, message shape, abort or unsubscribe failed");
      } finally {
        cleanup();
      }
    } finally {
      clearTimeout(timer);
      controller.abort();
      off();
    }
  }
}

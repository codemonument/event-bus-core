import { toAsyncIterable, type Subscribable } from "@codemonument/event-bus-core";

/** Attach before reading the initial state, even if the client pauses after the first yield. */
export async function* snapshotAndUpdates<S, E>(
  readSnapshot: () => S,
  events: Subscribable<E>,
  signal: AbortSignal,
) {
  if (signal.aborted) return;
  const updates = toAsyncIterable(events, { signal })[Symbol.asyncIterator]();
  try {
    yield { type: "snapshot", value: readSnapshot() } as const;
    while (!signal.aborted) {
      const result = await updates.next();
      if (result.done || signal.aborted) return;
      yield { type: "update", value: result.value } as const;
    }
  } catch (error) {
    if (!signal.aborted || error !== signal.reason) throw error;
  } finally {
    await updates.return?.();
  }
}

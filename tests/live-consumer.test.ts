import { expect, it, vi } from "vite-plus/test";
import { createChannel, type Subscribable } from "../packages/core/mod.ts";
import { snapshotAndUpdates } from "../playground/node/live.ts";

function store() {
  const events = createChannel<Readonly<{ revision: number }>>();
  let current: Readonly<{ revision: number }> = Object.freeze({ revision: 0 });
  const listeners = new Set<() => void>();
  const source: Subscribable<typeof current> = {
    subscribe(fn) {
      const stop = events.subscribe(fn);
      listeners.add(stop);
      return () => {
        listeners.delete(stop);
        stop();
      };
    },
  };
  return {
    source,
    listeners,
    read: () => current,
    change: () => {
      current = Object.freeze({ revision: current.revision + 1 });
      events.emit(current);
    },
  };
}

it("delivers a burst across the initial snapshot and isolates independent consumers", async () => {
  const { source, listeners, read, change } = store();
  const controller = new AbortController();
  const live = snapshotAndUpdates(read, source, controller.signal);
  const diagnostics = vi.fn();
  const stop = source.subscribe(diagnostics);
  const insights = vi.fn();
  const unsubscribe = source.subscribe(insights);
  const snapshot = await live.next();
  expect(listeners.size).toBe(3);
  change();
  stop();
  change();
  expect(snapshot.value).toEqual({ type: "snapshot", value: { revision: 0 } });
  expect(diagnostics).toHaveBeenCalledTimes(1);
  expect(insights).toHaveBeenCalledTimes(2);
  expect((await live.next()).value).toEqual({ type: "update", value: { revision: 1 } });
  expect((await live.next()).value).toEqual({ type: "update", value: { revision: 2 } });
  const pending = live.next();
  controller.abort();
  expect((await pending).done).toBe(true);
  expect(listeners.size).toBe(1);
  unsubscribe();
  expect(listeners.size).toBe(0);
});

it("releases a subscription if the client leaves after just the snapshot", async () => {
  const { source, listeners, read } = store();
  const live = snapshotAndUpdates(read, source, new AbortController().signal);
  await live.next();
  await live.return();
  expect(listeners.size).toBe(0);
});

it("surfaces overflow and allows a new client to resynchronize", async () => {
  const { source, listeners, read, change } = store();
  const signal = new AbortController().signal;
  const live = snapshotAndUpdates(read, source, signal);
  await live.next();
  for (let i = 0; i < 257; i++) change();
  await expect(live.next()).rejects.toBeInstanceOf(RangeError);
  expect(listeners.size).toBe(0);
  const retry = snapshotAndUpdates(read, source, signal);
  expect((await retry.next()).value).toEqual({ type: "snapshot", value: { revision: 257 } });
  await retry.return();
  expect(listeners.size).toBe(0);
});

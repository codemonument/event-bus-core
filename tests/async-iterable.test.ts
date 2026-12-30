import { EventBusRxJS } from "../packages/rxjs/mod.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import { BusEvent, toAsyncIterable, type Subscribable } from "../packages/core/mod.ts";

class Update extends BusEvent<number> {}

describe("EventBusRxJS async iteration", () => {
  it("keeps the second event while the reader processes the first", async () => {
    vi.useFakeTimers();
    const bus = new EventBusRxJS<Update>();
    const reader = bus.eventStreamAsAsyncIterable()[Symbol.asyncIterator]();
    try {
      const first = reader.next();
      bus.emit(new Update(1));
      bus.emit(new Update(2));
      await vi.runAllTimersAsync();
      expect((await first).value.payload).toBe(1);

      const second = reader.next();
      bus.emit(new Update(3)); // Sentinel to detect a missed update without timing out.
      await vi.runAllTimersAsync();
      expect((await second).value.payload).toBe(2);
    } finally {
      vi.useRealTimers();
      await reader.return?.();
    }
  });
});

function makeSource<T>() {
  const listeners = new Set<(value: T) => void>();
  const source: Subscribable<T> = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    source,
    listeners,
    emit: (value: T) => {
      for (const listener of listeners) listener(value);
    },
  };
}

describe("toAsyncIterable", () => {
  it("allocates separate queues on iteration and detaches each reader on return", async () => {
    const { source, emit, listeners } = makeSource<number>();
    const events = toAsyncIterable(source);
    expect(listeners.size).toBe(0);
    const fast = events[Symbol.asyncIterator]();
    const slow = events[Symbol.asyncIterator]();
    expect(listeners.size).toBe(2);

    emit(1);
    expect(await fast.next()).toEqual({ value: 1, done: false });
    await fast.return!();
    expect(listeners.size).toBe(1);

    emit(2);
    expect(await slow.next()).toEqual({ value: 1, done: false });
    expect(await slow.next()).toEqual({ value: 2, done: false });
    await slow.return!();
    expect(listeners.size).toBe(0);
  });

  it("resolves concurrent reads in order, including undefined, and closes pending reads", async () => {
    const { source, emit } = makeSource<number | undefined>();
    const reader = toAsyncIterable(source)[Symbol.asyncIterator]();
    const reads = [reader.next(), reader.next(), reader.next(), reader.next()];
    emit(undefined);
    emit(2);
    await reader.return!();
    expect(await Promise.all(reads)).toEqual([
      { done: false, value: undefined },
      { done: false, value: 2 },
      { done: true, value: undefined },
      { done: true, value: undefined },
    ]);
    expect((await reader.next()).done).toBe(true);
  });

  it("unsubscribes on break", async () => {
    const { source, emit, listeners } = makeSource<number>();
    const events = toAsyncIterable(source);
    queueMicrotask(() => emit(1));
    for await (const event of events) {
      expect(event).toBe(1);
      break;
    }
    expect(listeners.size).toBe(0);
  });

  it("rejects a pending read with the abort reason and detaches immediately", async () => {
    const { source, listeners } = makeSource<number>();
    const controller = new AbortController();
    const reader = toAsyncIterable(source, { signal: controller.signal })[Symbol.asyncIterator]();
    const pending = reader.next();
    controller.abort(new Error("stop"));
    expect(listeners.size).toBe(0);
    await expect(pending).rejects.toBe(controller.signal.reason);
    expect((await reader.next()).done).toBe(true);
  });

  it("skips subscribing if already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const source = { subscribe: vi.fn(() => () => {}) };
    const reader = toAsyncIterable(source, { signal: controller.signal })[Symbol.asyncIterator]();
    await expect(reader.next()).rejects.toBe(controller.signal.reason);
    expect(source.subscribe).not.toHaveBeenCalled();
    expect((await reader.next()).done).toBe(true);
  });

  it("reports overflow once and releases the subscription", async () => {
    const { source, emit, listeners } = makeSource<number>();
    const reader = toAsyncIterable(source)[Symbol.asyncIterator]();
    for (let n = 0; n < 256; n++) emit(n);
    expect(listeners.size).toBe(1);
    emit(256);
    expect(listeners.size).toBe(0);
    await expect(reader.next()).rejects.toBeInstanceOf(RangeError);
    expect((await reader.next()).done).toBe(true);
  });

  it("cleans up exactly once if the source overflows during subscribe", async () => {
    const unsubscribe = vi.fn();
    const source: Subscribable<number> = {
      subscribe(listener) {
        listener(1);
        listener(2);
        return unsubscribe;
      },
    };
    const reader = toAsyncIterable(source, { capacity: 1 })[Symbol.asyncIterator]();
    await expect(reader.next()).rejects.toBeInstanceOf(RangeError);
    await reader.return!();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("rejects pending reads and releases the subscription on throw", async () => {
    const { source, listeners } = makeSource<number>();
    const reader = toAsyncIterable(source)[Symbol.asyncIterator]();
    const reason = new Error("reader failed");
    const pending = reader.next();
    await expect(reader.throw!(reason)).rejects.toBe(reason);
    await expect(pending).rejects.toBe(reason);
    expect(listeners.size).toBe(0);
    expect((await reader.next()).done).toBe(true);
  });

  it.each([
    ["drop-oldest", [2, 3]],
    ["drop-newest", [1, 2]],
  ] as const)("forwards the %s policy through the bus", async (overflow, expected) => {
    const bus = new EventBusRxJS<Update>();
    const events = bus.eventStreamAsAsyncIterable({ capacity: 2, overflow });
    const reader = events[Symbol.asyncIterator]();
    for (const n of [1, 2, 3]) bus.emit(new Update(n));
    expect([(await reader.next()).value.payload, (await reader.next()).value.payload]).toEqual(
      expected,
    );
    await reader.return!();
  });

  it("rejects invalid capacities before subscribing", () => {
    const { source, listeners } = makeSource<number>();
    for (const capacity of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => toAsyncIterable(source, { capacity })[Symbol.asyncIterator]()).toThrow(
        RangeError,
      );
    }
    expect(listeners.size).toBe(0);
  });
});

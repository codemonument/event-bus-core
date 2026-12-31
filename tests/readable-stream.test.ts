import { describe, expect, it, vi } from "vite-plus/test";
import { toReadableStream } from "../packages/core/mod.ts";
import type { Subscribable } from "../packages/core/mod.ts";

function makeSource<T>() {
  const stop = vi.fn();
  let emit: (value: T) => void;
  const source = {
    subscribe: vi.fn((listener: (value: T) => void) => {
      emit = listener;
      return stop;
    }),
  } satisfies Subscribable<T>;
  return { source, stop, emit: (value: T) => emit(value) };
}

describe("toReadableStream", () => {
  it("subscribes immediately and cancels without a reader", async () => {
    const { source, emit, stop } = makeSource<number>();
    const stream = toReadableStream(source);
    expect(source.subscribe).toHaveBeenCalledTimes(1);
    emit(1);
    await stream.cancel("stop");
    await stream.cancel();
    emit(2);
    expect(stop).toHaveBeenCalledTimes(1);
    expect((await stream.getReader().read()).done).toBe(true);
  });

  it.each(["error", "drop-newest"] as const)(
    "delivers pending reads before buffering with %s",
    async (overflow) => {
      const { source, emit, stop } = makeSource<number | undefined>();
      const reader = toReadableStream(source, { capacity: 1, overflow }).getReader();
      const reads = [reader.read(), reader.read()];
      emit(undefined);
      emit(2);
      emit(3);
      expect(await Promise.all([...reads, reader.read()])).toEqual([
        { done: false, value: undefined },
        { done: false, value: 2 },
        { done: false, value: 3 },
      ]);
      const pending = reader.read();
      await reader.cancel();
      expect((await pending).done).toBe(true);
      await reader.closed;
      expect(stop).toHaveBeenCalledTimes(1);
    },
  );

  it("errors reader.closed on the first excess value even between reads", async () => {
    const { source, emit, stop } = makeSource<number>();
    const reader = toReadableStream(source).getReader();
    emit(-1);
    await reader.read();
    for (let i = 0; i < 256; i++) emit(i);
    expect(stop).not.toHaveBeenCalled();
    emit(256);
    expect(stop).toHaveBeenCalledTimes(1);
    await expect(reader.closed).rejects.toBeInstanceOf(RangeError);
    await expect(reader.read()).rejects.toBeInstanceOf(RangeError);
  });

  it("cleans up synchronous overflow during subscription before any reader exists", async () => {
    const stop = vi.fn();
    const stream = toReadableStream<number>(
      {
        subscribe(listener) {
          listener(1);
          listener(2);
          listener(3);
          return stop;
        },
      },
      { capacity: 1 },
    );
    expect(stop).toHaveBeenCalledTimes(1);
    await expect(stream.getReader().closed).rejects.toBeInstanceOf(RangeError);
  });

  it.each([
    ["drop-oldest", [2, 3]],
    ["drop-newest", [1, 2]],
  ] as const)("applies %s across turns with no extra prefetch", async (overflow, expected) => {
    const { source, emit, stop } = makeSource<number>();
    const reader = toReadableStream(source, { capacity: 2, overflow }).getReader();
    emit(1);
    await Promise.resolve();
    emit(2);
    emit(3);
    expect([(await reader.read()).value, (await reader.read()).value]).toEqual(expected);
    const pending = reader.read();
    await Promise.resolve();
    emit(4);
    expect(await pending).toEqual({ value: 4, done: false });
    await reader.cancel();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["getReader", "before"],
    ["constructor", "before"],
    ["getReader", "after"],
  ])(
    "keeps drop-oldest bounded when %s acquires the next lock %s the burst",
    async (method, when) => {
      const { source, emit } = makeSource<number>();
      const stream = toReadableStream(source, { capacity: 1, overflow: "drop-oldest" });
      const first = stream.getReader();
      const pending = first.read();
      await Promise.resolve();
      first.releaseLock();
      const acquire = () =>
        method === "constructor" ? new ReadableStreamDefaultReader(stream) : stream.getReader();
      const early = when === "before" ? acquire() : undefined;
      emit(1);
      await expect(pending).rejects.toBeInstanceOf(TypeError);
      emit(2);
      const second = early ?? acquire();
      expect((await second.read()).value).toBe(2);
      await second.cancel();
    },
  );

  it.each([false, true])(
    "keeps the newest snapshots across direct reader changes (prior delivery: %s)",
    async (priorDelivery) => {
      const { source, emit } = makeSource<number>();
      const stream = toReadableStream(source, { capacity: 2, overflow: "drop-oldest" });
      const first = new ReadableStreamDefaultReader(stream);
      if (priorDelivery) {
        emit(0);
        expect((await first.read()).value).toBe(0);
      }
      const pending = first.read();
      await Promise.resolve();
      first.releaseLock();
      await expect(pending).rejects.toBeInstanceOf(TypeError);
      const second = new ReadableStreamDefaultReader(stream);
      emit(1);
      await Promise.resolve();
      emit(2);
      emit(3);
      expect([(await second.read()).value, (await second.read()).value]).toEqual([2, 3]);
      await second.cancel();
    },
  );

  it.each(["cancel", "abort"])("releases an empty drop-oldest stream on %s", async (action) => {
    const { source, stop } = makeSource<number>();
    const controller = new AbortController();
    const reader = toReadableStream(source, {
      overflow: "drop-oldest",
      signal: controller.signal,
    }).getReader();
    const pending = reader.read();
    if (action === "abort") {
      controller.abort();
      await expect(pending).rejects.toBe(controller.signal.reason);
    } else {
      await reader.cancel();
      expect((await pending).done).toBe(true);
    }
    expect(stop).toHaveBeenCalledOnce();
  });

  it("skips subscription for an already aborted signal", async () => {
    const { source } = makeSource<number>();
    const signal = AbortSignal.abort(new Error("stop"));
    const reader = toReadableStream(source, { signal }).getReader();
    expect(source.subscribe).not.toHaveBeenCalled();
    await expect(reader.closed).rejects.toBe(signal.reason);
    await expect(reader.read()).rejects.toBe(signal.reason);
  });

  it.each([true, false])("aborts immediately with pending read = %s", async (pending) => {
    const { source, emit, stop } = makeSource<number>();
    const controller = new AbortController();
    const reader = toReadableStream(source, { signal: controller.signal }).getReader();
    const read = pending ? reader.read() : undefined;
    if (!pending) emit(1);
    controller.abort(new Error("stop"));
    expect(stop).toHaveBeenCalledTimes(1);
    await expect(reader.closed).rejects.toBe(controller.signal.reason);
    await expect(read ?? reader.read()).rejects.toBe(controller.signal.reason);
  });

  it("validates options before subscribing", () => {
    const { source } = makeSource<number>();
    for (const capacity of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => toReadableStream(source, { capacity })).toThrow(RangeError);
    }
    // @ts-expect-error Invalid policies must also fail at runtime.
    expect(() => toReadableStream(source, { overflow: "unknown" })).toThrow(TypeError);
    expect(source.subscribe).not.toHaveBeenCalled();
  });
});

it("keeps the latest snapshot until the first pull despite concurrent reads", async () => {
  const { source, emit } = makeSource<number>();
  const reader = toReadableStream(source, { capacity: 1, overflow: "drop-oldest" }).getReader();
  const first = reader.read(),
    second = reader.read();
  emit(1);
  emit(2);
  emit(3);
  try {
    expect((await first).value).toBe(3);
    emit(4);
    expect((await second).value).toBe(4);
  } finally {
    await reader.cancel();
  }
});

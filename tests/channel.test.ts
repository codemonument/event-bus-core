import { describe, expect, it, vi } from "vite-plus/test";
import { createChannel, type Channel, type ChannelOptions } from "../packages/core/mod.ts";
import type { Subscribable } from "../packages/core/mod.ts";

describe("createChannel", () => {
  it("delivers synchronously in registration order without replay", () => {
    const channel: Channel<string | undefined> = createChannel<string | undefined>();
    const source: Subscribable<string | undefined> = channel;
    const calls: string[] = [];
    channel.emit("before");
    source.subscribe((value) => calls.push(`a:${value}`));
    source.subscribe((value) => calls.push(`b:${value}`));
    channel.emit(undefined);
    expect(calls).toEqual(["a:undefined", "b:undefined"]);
  });

  it("finishes each value before draining nested emits in FIFO order", () => {
    const channel = createChannel<number>();
    const calls: string[] = [];
    channel.subscribe((value) => {
      calls.push(`a${value}`);
      if (value === 1) {
        channel.emit(2);
        channel.emit(3);
      }
      if (value === 2) channel.emit(4);
    });
    channel.subscribe((value) => calls.push(`b${value}`));
    channel.emit(1);
    expect(calls).toEqual(["a1", "b1", "a2", "b2", "a3", "b3", "a4", "b4"]);
  });

  it("drains long chains without growing the call stack", () => {
    const channel = createChannel<number>();
    let count = 0;
    channel.subscribe((value) => {
      count++;
      if (value < 20000) channel.emit(value + 1);
    });
    channel.emit(1);
    expect(count).toBe(20000);
  });

  it("skips removed registrations and includes replacements on the next queued value", () => {
    const channel = createChannel<number>();
    const listener = vi.fn();
    const stop = channel.subscribe(() => {
      stop();
      remove();
      channel.subscribe(listener);
      channel.emit(2);
    });
    const remove = channel.subscribe(listener);
    channel.emit(1);
    expect(listener.mock.calls).toEqual([[2]]);
  });

  it("cleans up duplicate registrations independently and idempotently", () => {
    const channel = createChannel<number>();
    const listener = vi.fn();
    expect(channel.listenerCount()).toBe(0);
    const first = channel.subscribe(listener);
    const second = channel.subscribe(listener);
    expect(channel.listenerCount()).toBe(2);
    channel.emit(1);
    first();
    first();
    expect(channel.listenerCount()).toBe(1);
    channel.emit(2);
    second();
    expect(channel.listenerCount()).toBe(0);
    channel.emit(3);
    expect(listener.mock.calls).toEqual([[1], [1], [2]]);
  });

  it("reports the thrown value and payload while continuing delivery", () => {
    const onListenerError = vi.fn();
    const options: ChannelOptions<number> = { onListenerError };
    const channel = createChannel(options);
    const listener = vi.fn();
    channel.subscribe(() => {
      throw "failure";
    });
    channel.subscribe(listener);
    channel.emit(7);
    expect(onListenerError.mock.calls).toEqual([["failure", 7]]);
    expect(listener.mock.calls).toEqual([[7]]);
  });

  it("logs unhandled errors and keeps delivering", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const channel = createChannel<number>();
      const error = new Error("failed");
      const listener = vi.fn();
      channel.subscribe(() => {
        throw error;
      });
      channel.subscribe(listener);
      channel.emit(1);
      expect(log).toHaveBeenCalledWith(expect.any(String), error);
      expect(listener.mock.calls).toEqual([[1]]);
    } finally {
      log.mockRestore();
    }
  });

  it("preserves current, queued and future delivery when error reporting fails", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {
      throw new Error("console failed");
    });
    try {
      const channel = createChannel<number>({
        onListenerError() {
          throw new Error("handler failed");
        },
      });
      const listener = vi.fn();
      channel.subscribe((value) => {
        if (value === 1) channel.emit(2);
        throw new Error("listener failed");
      });
      channel.subscribe(listener);
      channel.emit(1);
      channel.emit(3);
      expect(listener.mock.calls).toEqual([[1], [2], [3]]);
      expect(log).toHaveBeenCalledTimes(3);
    } finally {
      log.mockRestore();
    }
  });
});

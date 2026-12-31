import { expect, it, vi } from "vite-plus/test";
import { BusEvent, createChannel, EventBus } from "../packages/core/mod.ts";

class Message extends BusEvent<string> {}

it.each(["linear", "adaptive"] as const)(
  "disposes %s listeners on exceptional scope exit",
  (routing) => {
    const bus = new EventBus<Message>({ routing });
    const channel = createChannel<string>();
    const failure = new Error("failed");
    expect(() => {
      using _raw = bus.subscribe(() => {});
      using _typed = bus.on(Message, () => {});
      using _once = bus.once(Message, () => {});
      using _channel = channel.subscribe(() => {});
      expect(bus.listenerCount()).toBe(3);
      expect(channel.listenerCount()).toBe(1);
      throw failure;
    }).toThrow(failure);
    expect(bus.listenerCount()).toBe(0);
    expect(channel.listenerCount()).toBe(0);
  },
);

it("allows disposal after manual cleanup, abort, skipped registration and once delivery", () => {
  const bus = new EventBus<Message>();
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const listener = vi.fn();
  {
    using manual = bus.on(Message, listener);
    manual();
    using _aborted = bus.subscribe(listener, options);
    controller.abort();
    using _skipped = bus.on(Message, listener, options);
    using _once = bus.once(Message, listener);
    bus.emit(new Message("hello"));
    expect(bus.listenerCount()).toBe(0);
  }
  expect(listener).toHaveBeenCalledExactlyOnceWith("hello");
});

it("supports DisposableStack and independent cleanup for duplicate listeners", () => {
  const channel = createChannel<number>();
  const listener = vi.fn();
  const off = channel.subscribe(listener);
  {
    using stack = new DisposableStack();
    stack.use(channel.subscribe(listener));
    expect(channel.listenerCount()).toBe(2);
  }
  expect(channel.listenerCount()).toBe(1);
  off[Symbol.dispose]();
  off();
  expect(channel.listenerCount()).toBe(0);
});

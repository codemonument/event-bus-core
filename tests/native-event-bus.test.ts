import { getEventListeners } from "node:events";
import { expect, it, vi } from "vite-plus/test";
import { BusEvent, EventBus, toAsyncIterable } from "../packages/core/mod.ts";

class Message extends BusEvent<string> {}
class Reply extends Message {}
class Closed extends BusEvent<void> {}

it("counts active registrations across classes and removes once before its callback", () => {
  const bus = new EventBus<Message | Closed>();
  const counts: number[] = [];
  const off = bus.subscribe(() => {});
  const offClosed = bus.on(Closed, () => {});
  const cancel = bus.once(Message, () => counts.push(bus.listenerCount()));
  bus.emit(new Closed());
  expect(bus.listenerCount()).toBe(3);
  bus.emit(new Reply("hello"));
  expect(counts).toEqual([2]);
  cancel();
  expect(bus.listenerCount()).toBe(2);
  off();
  offClosed();
  expect(bus.listenerCount()).toBe(0);
});

it("filters by class and delivers raw events and payloads in registration order", () => {
  const bus = new EventBus<Message | Closed>();
  const seen: unknown[] = [];
  const off = bus.on(Message, (text) => seen.push(text));
  bus.subscribe((event) => seen.push(event));
  const reply = new Reply("hello");
  const closed = new Closed();
  bus.emit(closed);
  bus.emit(reply);
  off();
  bus.emit(reply);
  expect(seen).toEqual([closed, "hello", reply, reply]);
});

it("removes once listeners before nested delivery even when they throw", () => {
  const report = vi.fn();
  const bus = new EventBus({ onListenerError: report });
  const seen: string[] = [];
  const failure = new Error("failed");
  const first = new Message("first");
  bus.once(Message, () => {
    bus.emit(new Message("nested"));
    throw failure;
  });
  bus.on(Message, (text) => seen.push(text));
  bus.emit(new Closed());
  bus.emit(first);
  expect(report).toHaveBeenCalledExactlyOnceWith(failure, first);
  expect(seen).toEqual(["first", "nested"]);
});

it("allows cancelling a one-shot registration before a match", () => {
  const bus = new EventBus();
  const callback = vi.fn();
  const cancel = bus.once(Closed, callback);
  cancel();
  cancel();
  bus.emit(new Closed());
  expect(callback).not.toHaveBeenCalled();
});

it("supports independent scoped and async subscriptions", async () => {
  const bus = new EventBus<Message>();
  const listener = vi.fn();
  const controller = new AbortController();
  bus.on(Message, listener, { signal: controller.signal });
  const reader = toAsyncIterable(bus)[Symbol.asyncIterator]();
  expect(bus.listenerCount()).toBe(2);
  bus.emit(new Message("first"));
  controller.abort();
  expect(bus.listenerCount()).toBe(1);
  bus.emit(new Message("second"));
  expect(listener).toHaveBeenCalledExactlyOnceWith("first");
  expect((await reader.next()).value.payload).toBe("first");
  expect((await reader.next()).value.payload).toBe("second");
  await reader.return?.();
  expect(bus.listenerCount()).toBe(0);
});

it("removes duplicate registrations independently and detaches abort handlers", () => {
  const bus = new EventBus<Message>();
  const listener = vi.fn();
  const controller = new AbortController();
  const off = bus.on(Message, listener, { signal: controller.signal });
  const other = bus.on(Message, listener);
  bus.subscribe(() => {});
  expect(bus.listenerCount()).toBe(3);
  off();
  off();
  expect(getEventListeners(controller.signal, "abort")).toHaveLength(0);
  controller.abort();
  expect(bus.listenerCount()).toBe(2);
  bus.emit(new Reply("hello"));
  expect(listener).toHaveBeenCalledExactlyOnceWith("hello");
  other();
  expect(bus.listenerCount()).toBe(1);
});

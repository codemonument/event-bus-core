import { expect, it, vi } from "vite-plus/test";
import { BusEvent, EventBus, defineEvent } from "../packages/core/mod.ts";

class Message extends defineEvent("message")<string> {}
class Reply extends Message {}
class Closed extends BusEvent<void> {}

function populate(bus: EventBus) {
  return Array.from({ length: 16 }, () => bus.on(class extends BusEvent<void> {}, () => {}));
}

it.each(["linear", "adaptive"] as const)(
  "preserves listener order and cleanup with %s routing",
  (routing) => {
    const log: string[] = [];
    const bus = new EventBus({
      routing,
      onListenerError: (error, event) => {
        log.push(String(error), event.type);
      },
    });
    populate(bus);
    const controller = new AbortController();
    const duplicate = () => log.push("duplicate");
    bus.on(Message, (text) => log.push(text));
    bus.subscribe((event) => log.push(event.type));
    bus.once(Reply, () => {
      log.push(String(bus.listenerCount()));
      bus.emit(new Closed());
      bus.emit(new Reply("next"));
      controller.abort();
      off();
      off();
      bus.on(Message, () => log.push("late"));
      throw new Error("failed");
    });
    const off = bus.on(Reply, duplicate);
    bus.on(Reply, duplicate);
    bus.on(Message, () => log.push("aborted"), { signal: controller.signal });
    bus.emit(new Reply("first"));
    bus.once(Message, duplicate, { signal: controller.signal });
    expect(bus.listenerCount()).toBe(20);
    expect(log).toEqual([
      "first",
      "Reply",
      "21",
      "Error: failed",
      "Reply",
      "duplicate",
      "Closed",
      "next",
      "Reply",
      "duplicate",
      "late",
    ]);
  },
);

it("switches routing in both directions between queued events", () => {
  const bus = new EventBus({ routing: "adaptive" });
  const log: string[] = [];
  bus.once(Closed, () => {
    bus.emit(new Reply("indexed"));
    const remove = populate(bus);
    bus.once(Message, () => {
      for (const off of remove) off();
      bus.on(Reply, () => log.push("added"));
      bus.emit(new Reply("linear"));
    });
    bus.on(Closed, () => log.push("too soon"));
  });
  bus.on(Message, (value) => log.push(value));
  bus.emit(new Closed());
  expect(log).toEqual(["indexed", "linear", "added"]);
  expect(bus.listenerCount()).toBe(3);
});

it("evaluates inherited custom instanceof getters at delivery and isolates errors", () => {
  const report = vi.fn();
  const bus = new EventBus({ routing: "adaptive", onListenerError: report });
  populate(bus);
  const log: string[] = [];
  class Custom extends Message {
    static get [Symbol.hasInstance]() {
      log.push("check");
      return (value: unknown) => value instanceof Message;
    }
  }
  class Derived extends Custom {}
  class Broken extends Message {
    static get [Symbol.hasInstance](): (value: unknown) => boolean {
      throw new Error("broken");
    }
  }
  bus.on(Broken, () => log.push("unexpected"));
  bus.on(Derived, (value) => log.push(value));
  bus.on(Message.bind(null), () => log.push("bound"));
  bus.subscribe(() => log.push("raw"));
  expect(log).toEqual([]);
  const first = new Message("first");
  bus.emit(first);
  expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(Error), first);
  expect(log).toEqual(["check", "first", "bound", "raw"]);
});

it("falls back to individual checks when prototype traversal fails", () => {
  const report = vi.fn();
  const bus = new EventBus({ routing: "adaptive", onListenerError: report });
  populate(bus);
  const raw = vi.fn();
  bus.subscribe(raw);
  const failure = new Error("unavailable prototype");
  const event = new Proxy(new Message("value"), {
    getPrototypeOf() {
      throw failure;
    },
  });
  bus.emit(event);
  expect(report).toHaveBeenCalledTimes(16);
  expect(report.mock.calls.every(([error, value]) => error === failure && value === event)).toBe(
    true,
  );
  expect(raw).toHaveBeenCalledTimes(1);
  expect(raw.mock.calls[0][0] === event).toBe(true);
});

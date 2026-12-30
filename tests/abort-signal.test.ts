import { getEventListeners } from "node:events";
import { describe, expect, it, vi } from "vite-plus/test";
import { createChannel, EventBus, EventBusGroup, type Subscribable } from "../packages/core/mod.ts";
import { EventBusRxJS } from "../packages/rxjs/mod.ts";
import { EventWithPayload, PlainEvent } from "./_testdata/events.mock.ts";

describe("abortable subscriptions", () => {
  it("skips already aborted registrations and returns safe cleanup functions", () => {
    const signal = AbortSignal.abort();
    const listener = vi.fn();
    const channel = createChannel<number>();
    const bus = new EventBus();
    const rx = new EventBusRxJS();
    const stops = [
      channel.subscribe(listener, { signal }),
      bus.subscribe(listener, { signal }),
      bus.on(PlainEvent, listener, { signal }),
      bus.once(PlainEvent, listener, { signal }),
      rx.subscribe(listener, { signal }),
    ];
    channel.emit(1);
    bus.emit(new PlainEvent());
    rx.emit(new PlainEvent());
    expect(listener).not.toHaveBeenCalled();
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
    for (const stop of stops) {
      stop();
      stop();
    }
  });

  it("skips aborted listeners in the current snapshot and queued emissions", () => {
    const controller = new AbortController();
    const channel = createChannel<number>();
    const source: Subscribable<number> = channel;
    const listener = vi.fn();
    channel.subscribe((value) => {
      if (value === 1) {
        channel.emit(2);
        controller.abort();
      }
    });
    const off = source.subscribe(listener, { signal: controller.signal });
    channel.subscribe(listener);
    channel.emit(1);
    expect(listener.mock.calls).toEqual([[1], [2]]);
    off();
    expect(getEventListeners(controller.signal, "abort")).toHaveLength(0);
  });

  it("removes only the manually stopped registration from a shared signal", () => {
    const controller = new AbortController();
    const { signal } = controller;
    const bus = new EventBus();
    const listener = vi.fn();
    const stop = bus.subscribe(listener, { signal });
    bus.on(PlainEvent, listener, { signal });
    bus.once(EventWithPayload, listener, { signal });
    stop();
    stop();
    expect(getEventListeners(signal, "abort")).toHaveLength(2);
    bus.emit(new PlainEvent());
    controller.abort();
    bus.emit(new PlainEvent());
    bus.emit(new EventWithPayload({ name: "Ada" }));
    expect(listener).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
  });

  it("detaches once before the first matching callback", () => {
    const { signal } = new AbortController();
    const bus = new EventBus();
    const counts: number[] = [];
    const stop = bus.once(
      PlainEvent,
      () => {
        counts.push(getEventListeners(signal, "abort").length);
      },
      { signal },
    );
    bus.emit(new EventWithPayload({ name: "Ada" }));
    expect(getEventListeners(signal, "abort")).toHaveLength(1);
    bus.emit(new PlainEvent());
    bus.emit(new PlainEvent());
    expect(counts).toEqual([0]);
    stop();
  });

  it("cleans up group registrations even with a one-argument source", () => {
    const controller = new AbortController();
    const { signal } = controller;
    const channel = createChannel<PlainEvent>();
    const group = new EventBusGroup<PlainEvent>({ subscribe: (fn) => channel.subscribe(fn) });
    const listener = vi.fn();
    group.on(PlainEvent, listener, { signal });
    group.on(PlainEvent, listener, { signal: AbortSignal.abort() });
    controller.abort();
    channel.emit(new PlainEvent());
    expect(listener).not.toHaveBeenCalled();
    const other = new AbortController();
    group.on(PlainEvent, listener, { signal: other.signal });
    group.unsubscribeAll();
    expect(getEventListeners(other.signal, "abort")).toHaveLength(0);
  });

  it("keeps registrations added during group cleanup", () => {
    const channel = createChannel<PlainEvent>();
    const listener = vi.fn();
    const group = new EventBusGroup<PlainEvent>({
      subscribe(fn) {
        const off = channel.subscribe(fn);
        return () => {
          off();
          group.on(PlainEvent, listener);
        };
      },
    });
    group.on(PlainEvent, listener, { signal: new AbortController().signal });
    group.unsubscribeAll();
    channel.emit(new PlainEvent());
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("releases the RxJS subscription and its abort handler on either cleanup path", () => {
    const controller = new AbortController();
    const { signal } = controller;
    const bus = new EventBusRxJS();
    const listener = vi.fn();
    bus.subscribe(listener, { signal })();
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
    const stop = bus.subscribe(listener, { signal });
    bus.emit(new PlainEvent());
    controller.abort();
    bus.emit(new PlainEvent());
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
    stop();
  });
});

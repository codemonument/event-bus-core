import { EventBusRxJS as EventBus } from "../packages/rxjs/mod.ts";
import { config } from "rxjs";
import { describe, expect, it, vi } from "vite-plus/test";
import { defaultErrorCallback, EventBusGroup } from "../packages/core/mod.ts";
import { EventWithPayload, PlainEvent } from "./_testdata/events.mock.ts";

describe("EventBusGroup", () => {
  it("synchronously delivers only the matching payload with the registered context", () => {
    const bus = new EventBus();
    const group = new EventBusGroup(bus);
    const context = {};
    const listener = vi.fn();
    const payload = { name: "Bob" };

    group.on(EventWithPayload, listener, { callbackContext: context });
    bus.emit(new PlainEvent());
    bus.emit(new EventWithPayload(payload));

    expect(listener).toHaveBeenCalledExactlyOnceWith(payload);
    expect(listener.mock.contexts[0]).toBe(context);
  });

  it("unsubscribes every listener in this group without affecting another group", () => {
    const bus = new EventBus();
    const group = new EventBusGroup(bus);
    const otherGroup = new EventBusGroup(bus);
    const plain = vi.fn();
    const withPayload = vi.fn();
    const independent = vi.fn();
    group.on(PlainEvent, plain);
    group.on(EventWithPayload, withPayload);
    otherGroup.on(PlainEvent, independent);

    bus.emit(new PlainEvent());
    bus.emit(new EventWithPayload({ name: "Bob" }));
    expect(plain).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(withPayload).toHaveBeenCalledExactlyOnceWith({ name: "Bob" });
    expect(independent).toHaveBeenCalledTimes(1);

    group.unsubscribeAll();
    bus.emit(new PlainEvent());
    bus.emit(new EventWithPayload({ name: "Ada" }));
    expect(plain).toHaveBeenCalledTimes(1);
    expect(withPayload).toHaveBeenCalledTimes(1);
    expect(independent).toHaveBeenCalledTimes(2);
  });

  it("allows new registrations after repeated unsubscribeAll calls", () => {
    const bus = new EventBus();
    const group = new EventBusGroup(bus);
    const listener = vi.fn();
    group.on(PlainEvent, listener);
    group.unsubscribeAll();
    group.unsubscribeAll();

    group.on(PlainEvent, listener);
    bus.emit(new PlainEvent());
    expect(listener).toHaveBeenCalledTimes(1);
    group.unsubscribeAll();
    bus.emit(new PlainEvent());
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("uses the current group error handler even for existing listeners", () => {
    const bus = new EventBus();
    const initial = vi.fn();
    const replacement = vi.fn();
    const group = new EventBusGroup(bus, initial);
    const context = {};
    const failure = new Error("listener failed");
    group.on(
      PlainEvent,
      () => {
        throw failure;
      },
      { callbackContext: context },
    );

    bus.emit(new PlainEvent());
    expect(initial).toHaveBeenCalledTimes(1);
    expect(initial.mock.calls[0][0]).toBe(failure);
    expect(initial.mock.contexts[0]).toBe(context);

    group.setDefaultErrorCallback(replacement);
    bus.emit(new PlainEvent());
    expect(initial).toHaveBeenCalledTimes(1);
    expect(replacement).toHaveBeenCalledTimes(1);
    expect(replacement.mock.calls[0][0]).toBe(failure);
    expect(replacement.mock.contexts[0]).toBe(context);
  });

  it("routes errors exclusively to the local handler and continues delivery", () => {
    const bus = new EventBus();
    const fallback = vi.fn();
    const group = new EventBusGroup(bus, fallback);
    const local = vi.fn();
    const context = {};
    const failure = new Error("listener failed");
    const received: string[] = [];
    group.on(
      EventWithPayload,
      ({ name }) => {
        if (name === "Bob") throw failure;
        received.push(name);
      },
      { callbackContext: context, errorCallback: local },
    );

    bus.emit(new EventWithPayload({ name: "Bob" }));
    bus.emit(new EventWithPayload({ name: "Ada" }));
    expect(local).toHaveBeenCalledTimes(1);
    expect(local.mock.calls[0][0]).toBe(failure);
    expect(local.mock.contexts[0]).toBe(context);
    expect(fallback).not.toHaveBeenCalled();
    expect(received).toEqual(["Ada"]);
  });

  it("includes the error details in the default handler's diagnostic", () => {
    expect(() => defaultErrorCallback({ code: "MISSING_NAME" })).toThrow(/MISSING_NAME/);
  });

  it("reports unhandled listener failures asynchronously through RxJS", () => {
    const bus = new EventBus();
    const group = new EventBusGroup(bus);
    group.on(PlainEvent, () => {
      throw new Error("listener failed");
    });
    const previous = config.onUnhandledError;
    const report = vi.fn();
    vi.useFakeTimers();
    try {
      config.onUnhandledError = report;
      bus.emit(new PlainEvent());
      expect(report).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(report).toHaveBeenCalledTimes(1);
      expect(report.mock.calls[0][0]).toBeInstanceOf(Error);
      expect(report.mock.calls[0][0].message).toContain("[event-bus-group]");
    } finally {
      config.onUnhandledError = previous;
      vi.useRealTimers();
    }
  });
});

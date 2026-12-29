import {
  BusEvent,
  EventBusRxJS as EventBus,
  type EventualPayload,
  type payloadOf,
} from "../mod.ts";
import { describe, it, expect, expectTypeOf } from "vite-plus/test";
import pDefer from "p-defer";
import { type Observable, take, timeout, TimeoutError } from "rxjs";

import { type DemoPayload, EventWithPayload, PlainEvent } from "./_testdata/events.mock.ts";

// --- TESTS FOR EVENT BUS WITH ANY "BusEvent<unknown>" ALLOWED ---
describe("EventBus", () => {
  it("should instantiate EventBus", () => {
    expect(new EventBus()).toBeDefined();
  });

  it("should have BusEvent<unknown> as default TAllowedEvents type", () => {
    const ebus = new EventBus();
    const eventStream = ebus.eventStreamAsObservable();
    expectTypeOf(eventStream).toEqualTypeOf<Observable<BusEvent<unknown>>>();
  });

  it("should send and receive (paramless) demo event", async () => {
    const done = pDefer();
    const ebus = new EventBus();
    const demoEventInstance = new PlainEvent();

    const listener = ebus.on$(PlainEvent);
    expectTypeOf(listener).toEqualTypeOf<Observable<void>>();
    expectTypeOf(listener).toEqualTypeOf<Observable<EventualPayload<payloadOf<PlainEvent>>>>();

    listener.pipe(take(1)).subscribe((received) => {
      // Expect received event to be undefined, since this DemoEvent does not have a payload
      // Note, that the return type of on$ is correctly typed to Observable<void> in this case!
      expect(received).toEqual(undefined);
      done.resolve();
    });

    ebus.emit(demoEventInstance);
    await done.promise;
  });

  it("should send and receive EventWithPayload", async () => {
    const done = pDefer();
    const ebus = new EventBus();
    const payload: DemoPayload = { name: "Bob" };
    const demoEventInstance = new EventWithPayload(payload);

    ebus
      .on$(EventWithPayload)
      .pipe(take(1))
      .subscribe((received) => {
        // This checks, whether the type of 'event' variable is correctly coerced by TS
        // Since type information is removed from resulting js,
        // we can only check the contents of event, not the shape agains the intergace DemoPayload
        expect(received.name).toBe("Bob");
        expect(received).toEqual(payload);
        done.resolve();
      });

    ebus.emit(demoEventInstance);
    await done.promise;
  });

  it("should send and receive events as async iterable", async () => {
    const ebus = new EventBus();
    const demoEventInstance = new PlainEvent();

    // Emit events after some time to test async iterable
    setTimeout(() => {
      ebus.emit(demoEventInstance);
      ebus.emit(demoEventInstance);
      ebus.emit(demoEventInstance);
    }, 100);

    const expectedEventCount = 3;
    let currentEventCount = 0;

    const asyncIterable = ebus.eventStreamAsAsyncIterable();
    const receivedEvents: unknown[] = [];

    for await (const event of asyncIterable) {
      receivedEvents.push(event);
      currentEventCount++;
      if (currentEventCount === expectedEventCount) {
        break;
      }
    }

    expect(receivedEvents.length).toBe(3);
    expect(receivedEvents[0]).toBe(demoEventInstance);
    expect(receivedEvents[1]).toBe(demoEventInstance);
    expect(receivedEvents[2]).toBe(demoEventInstance);
  });
});

// --- TESTS FOR EVENT BUS WITH SPECIFIED ALLOWED EVENTS ---
describe("EventBus with specified allowed events", () => {
  it("should instantiate EventBus with specified allowed events", () => {
    const ebus = new EventBus<PlainEvent | EventWithPayload>();
    expect(ebus).toBeDefined();
    const eventStream = ebus.eventStreamAsObservable();
    expectTypeOf(eventStream).toEqualTypeOf<Observable<PlainEvent | EventWithPayload>>();
  });

  it("should send and receive events of specified allowed events", async () => {
    const done = pDefer();
    const ebus = new EventBus<PlainEvent | EventWithPayload>();
    const payload: DemoPayload = { name: "Bob" };

    ebus
      .on$(EventWithPayload)
      .pipe(take(1))
      .subscribe((received) => {
        expect(received.name).toBe("Bob");
        expect(received).toEqual(payload);
        done.resolve();
      });

    ebus.emit(new EventWithPayload(payload));
    await done.promise;
  });

  it("should not allow listening to events that are not specified in TAllowedEvents", () => {
    const ebus = new EventBus<PlainEvent | EventWithPayload>();
    class _UnallowedEvent extends BusEvent<void> {}

    // The event stream observable should only contain allowed event types
    expectTypeOf(ebus.eventStreamAsObservable()).not.toEqualTypeOf<Observable<_UnallowedEvent>>();
    expectTypeOf(ebus.eventStreamAsObservable()).toEqualTypeOf<
      Observable<PlainEvent | EventWithPayload>
    >();

    // But we should be able to listen to allowed events
    expectTypeOf(ebus.on$(PlainEvent)).toEqualTypeOf<Observable<void>>();
    expectTypeOf(ebus.on$(EventWithPayload)).toEqualTypeOf<Observable<DemoPayload>>();
  });

  it("should only accept 'PlainEvent' in on$ method, not 'EventWithPayload'", () => {
    // Create an EventBus that only allows PlainEvent
    const restrictedBus = new EventBus<PlainEvent>();

    // This should work - PlainEvent is allowed
    expectTypeOf(restrictedBus.on$(PlainEvent)).toEqualTypeOf<Observable<void>>();

    // Tests:
    // restrictedBus.on$(EventWithPayload);
    // (uncomment the line above to test manually)
    expectTypeOf(EventWithPayload).not.toExtend<Parameters<typeof restrictedBus.on$>[0]>();
    expectTypeOf(PlainEvent).toExtend<Parameters<typeof restrictedBus.on$>[0]>();
    // This is the check to test whether the test itself is working.
    // If you uncomment this, TypeScript will complain.
    // expectTypeOf(EventWithPayload
    //).toExtend<Parameters<typeof restrictedBus.on$>[0]>();

    class _UnallowedStringEvent extends BusEvent<string> {}

    // Tests:
    // restrictedBus.on$(_UnallowedStringEvent);
    // (uncomment the line above to test manually)

    // restrictedBus.on$(_UnallowedStringEvent); // Error: UnallowedStringEvent is not assignable to PlainEvent

    // The event stream should only contain PlainEvent
    expectTypeOf(restrictedBus.eventStreamAsObservable()).toEqualTypeOf<Observable<PlainEvent>>();
    expectTypeOf(restrictedBus.eventStreamAsObservable()).not.toEqualTypeOf<
      Observable<EventWithPayload>
    >();
  });

  it("should not accept BusEvent<string> in on$ method when TAllowedEvents is PlainEvent", () => {
    const restrictedBus = new EventBus<PlainEvent>();

    class _UnallowedStringEvent extends BusEvent<string> {}

    expectTypeOf(_UnallowedStringEvent).not.toExtend<Parameters<typeof restrictedBus.on$>[0]>();
    // Anti-Check to validate this test itself
    // If you uncomment this, TypeScript will complain.
    // expectTypeOf(_UnallowedStringEvent
    //).toExtend<Parameters<typeof restrictedBus.on$>[0]>();
  });

  it("should allow emitting two events extending BusEvent<void> even though one is not in TAllowedEvents", () => {
    const ebus = new EventBus<PlainEvent>();
    class _UnallowedEvent extends BusEvent<void> {}

    ebus.emit(new _UnallowedEvent());
    ebus.emit(new PlainEvent());
  });

  it("should disallow emitting two events extending BusEvent<void> with branded events", () => {
    class AllowedEvent extends BusEvent<void, "AllowedEvent"> {}
    class UnallowedEvent extends BusEvent<void, "UnallowedEvent"> {}
    const ebus = new EventBus<AllowedEvent>();

    ebus.emit(new AllowedEvent());
    expectTypeOf(new UnallowedEvent()).not.toExtend<AllowedEvent>();
    // Uncomment the line below to test manually, TypeScript will complain.
    // ebus.emit(new UnallowedEvent());
  });

  it("should correctly filter events in on$ even with unbranded events", async () => {
    const done = pDefer();
    const ebus = new EventBus<PlainEvent>();
    class _UnallowedEvent extends BusEvent<void> {}
    ebus
      .on$(_UnallowedEvent)
      .pipe(take(1), timeout(500))
      .subscribe({
        next: () => {
          done.reject(
            "Expected to not receive an event due to filtering on an _UnallowedEvent, but got one",
          );
        },
        error: (error) => {
          if (error instanceof TimeoutError) {
            done.resolve();
          } else {
            done.reject(error);
          }
        },
        complete: () => {
          done.reject(new Error("Expected to receive an event, but got nothing"));
        },
      });

    ebus.emit(new PlainEvent());

    await done.promise;
  });

  // WIP
  it("should not accept multiple payload-less events with branded events", () => {
    class AllowedPlainEvent extends BusEvent<void, "AllowedPlainEvent"> {}
    class UnallowedPlainEvent extends BusEvent<void, "UnallowedPlainEvent"> {}

    const restrictedBus = new EventBus<AllowedPlainEvent>();

    // Uncomment the line below to test manually, TypeScript will complain.
    // restrictedBus.on$(UnallowedPlainEvent);

    expectTypeOf(UnallowedPlainEvent).not.toExtend<Parameters<typeof restrictedBus.on$>[0]>();

    // Anti-Check to validate this test itself
    // If you uncomment this, TypeScript will complain.
    // expectTypeOf(UnallowedPlainEvent
    //).toExtend<Parameters<typeof restrictedBus.on$>[0]>();

    restrictedBus.emit(new AllowedPlainEvent());

    expectTypeOf(new UnallowedPlainEvent()).not.toExtend<
      Parameters<typeof restrictedBus.emit>[0]
    >();
    expectTypeOf(new AllowedPlainEvent()).toExtend<Parameters<typeof restrictedBus.emit>[0]>();
  });
});

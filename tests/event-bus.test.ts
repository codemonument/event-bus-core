import { EventBusRxJS as EventBus } from "../packages/rxjs/mod.ts";
import { describe, expect, it } from "vite-plus/test";
import { BusEvent } from "../packages/core/mod.ts";
import { EventWithPayload, PlainEvent } from "./_testdata/events.mock.ts";

describe("EventBus.on$", () => {
  it("delivers each matching payload synchronously, including undefined for plain events", () => {
    const bus = new EventBus<PlainEvent | EventWithPayload>();
    const plain: void[] = [];
    const named: unknown[] = [];
    bus.on$(PlainEvent).subscribe((payload) => plain.push(payload));
    bus.on$(EventWithPayload).subscribe((payload) => named.push(payload));

    const payload = { name: "Bob" };
    bus.emit(new PlainEvent());
    bus.emit(new EventWithPayload(payload));

    expect(plain).toStrictEqual([undefined]);
    expect(named).toHaveLength(1);
    expect(named[0]).toBe(payload);
  });

  it("preserves falsy payloads", () => {
    class ValueEvent extends BusEvent<number | boolean | string | null> {}
    const bus = new EventBus();
    const received: unknown[] = [];
    bus.on$(ValueEvent).subscribe((payload) => received.push(payload));

    for (const value of [0, false, "", null]) bus.emit(new ValueEvent(value));

    expect(received).toStrictEqual([0, false, "", null]);
  });

  it("distinguishes unbranded classes with the same name and payload type", () => {
    const First = class Update extends BusEvent<string> {};
    const Second = class Update extends BusEvent<string> {};
    const bus = new EventBus();
    const first: string[] = [];
    const second: string[] = [];
    bus.on$(First).subscribe((value) => first.push(value));
    bus.on$(Second).subscribe((value) => second.push(value));

    bus.emit(new First("a"));
    bus.emit(new Second("b"));
    bus.emit(new First("c"));
    bus.emit(new Second("d"));

    expect(first).toEqual(["a", "c"]);
    expect(second).toEqual(["b", "d"]);
  });

  it("includes subclasses and ignores unrelated events with the same explicit type", () => {
    class Parent extends BusEvent<number> {
      override type = "shared";
    }
    class Child extends Parent {
      override type = "child";
    }
    class Unrelated extends BusEvent<number> {
      override type = "shared";
    }
    const bus = new EventBus();
    const received: number[] = [];
    bus.on$(Parent).subscribe((value) => received.push(value));

    bus.emit(new Parent(1));
    bus.emit(new Unrelated(2));
    bus.emit(new Child(3));

    expect(received).toEqual([1, 3]);
  });
});

describe("EventBus raw streams", () => {
  it.each(["eventStreamAsObservable", "eventStream$"])(
    "%s delivers original events in order to independently subscribed listeners without replay",
    (api) => {
      const bus = new EventBus();
      const stream = api === "eventStream$" ? bus.eventStream$ : bus.eventStreamAsObservable();
      const first: BusEvent<unknown>[] = [];
      const second: BusEvent<unknown>[] = [];
      const plain = new PlainEvent();
      const named = new EventWithPayload({ name: "Bob" });
      const last = new PlainEvent();

      const subscription = stream.subscribe((event) => first.push(event));
      bus.emit(plain);
      stream.subscribe((event) => second.push(event));
      bus.emit(named);
      subscription.unsubscribe();
      bus.emit(last);

      expect(first).toHaveLength(2);
      expect(first[0]).toBe(plain);
      expect(first[1]).toBe(named);
      expect(second).toHaveLength(2);
      expect(second[0]).toBe(named);
      expect(second[1]).toBe(last);
    },
  );

  it("iterates a burst in order and stops after return()", async () => {
    const bus = new EventBus();
    const iterator = bus.eventStreamAsAsyncIterable()[Symbol.asyncIterator]();
    const events = [new PlainEvent(), new EventWithPayload({ name: "Bob" }), new PlainEvent()];

    const first = iterator.next();
    for (const event of events) bus.emit(event);

    const results = [await first, await iterator.next(), await iterator.next()];
    for (const [index, result] of results.entries()) {
      expect(result.done).toBe(false);
      expect(result.value).toBe(events[index]);
    }
    expect((await iterator.return?.())?.done).toBe(true);
    bus.emit(new PlainEvent());
    expect((await iterator.next()).done).toBe(true);
  });
});

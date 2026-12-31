import { describe, expect, it } from "vite-plus/test";
import { BusEvent, defineEvent, EventBus } from "../packages/core/mod.ts";
import {
  EventWithPayload,
  ExplicitTypeEvent,
  ImplicitTypeEvent,
  PlainEvent,
} from "./_testdata/events.mock.ts";

describe("BusEvent", () => {
  it("keeps the brand out of runtime instances", () => {
    class Started extends BusEvent<void, "Started"> {}
    expect(new Started()).not.toHaveProperty("__brand");
  });

  it("leaves the payload undefined for a payload-less event", () => {
    expect(new PlainEvent().payload).toBeUndefined();
  });

  it("preserves the original payload reference", () => {
    const payload = { name: "Bob" };
    expect(new EventWithPayload(payload).payload).toBe(payload);
  });

  it("uses the class name as the default event type", () => {
    expect(new ImplicitTypeEvent().type).toBe("ImplicitTypeEvent");
  });

  it("allows an explicit event type", () => {
    expect(new ExplicitTypeEvent().type).toBe("my-explicit-event-type");
  });
});

describe("defineEvent", () => {
  it("preserves the ID across subclasses while routing by constructor", () => {
    class Saved extends defineEvent("draft.saved")<string> {}
    class AutoSaved extends Saved {}
    class Unrelated extends defineEvent("draft.saved")<string> {}
    const event = new AutoSaved("42");
    expect(event).toBeInstanceOf(BusEvent);
    expect(Saved.id).toBe("draft.saved");
    expect(event.id).toBe(Saved.id);
    expect(event.type).toBe("AutoSaved");

    const bus = new EventBus();
    const seen: string[] = [];
    bus.on(Saved, (value) => seen.push(value));
    bus.emit(new Unrelated("other"));
    bus.emit(event);
    expect(seen).toEqual(["42"]);
  });
});

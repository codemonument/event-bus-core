import { describe, expect, it } from "vite-plus/test";
import {
  EventWithPayload,
  ExplicitTypeEvent,
  ImplicitTypeEvent,
  PlainEvent,
} from "./_testdata/events.mock.ts";

describe("BusEvent", () => {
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

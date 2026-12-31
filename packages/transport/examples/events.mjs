import { defineEvent, EventBus } from "@codemonument/event-bus-core";
import { createEventCodec, withTransport } from "@codemonument/event-bus-transport";

export class Ping extends defineEvent("ping") {}
export class Pong extends defineEvent("pong") {}
const isText = (value) => typeof value === "string";
export const codec = createEventCodec([
  { event: Ping, validate: isText },
  { event: Pong, validate: isText },
]);

export function responder(endpoint) {
  const bus = new EventBus();
  bus.on(Ping, (value) => bus.emit(new Pong(value)));
  return withTransport(bus, codec).connect(endpoint);
}

export function exchange(bus) {
  return new Promise((resolve) => {
    bus.once(Pong, resolve);
    bus.emit(new Ping("hello"));
  });
}

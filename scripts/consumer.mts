import { BusEvent, EventBusRxJS } from "@codemonument/event-bus-core";

class Message extends BusEvent<string, "message"> {}
class Other extends BusEvent<string, "other"> {}

const bus = new EventBusRxJS<Message>();
const received: string[] = [];
bus.on$(Message).subscribe((payload) => received.push(payload));
bus.emit(new Message("hello"));
if (received.length !== 1 || received[0] !== "hello") {
  throw new Error("Expected one message from the installed package");
}

// @ts-expect-error The emitted declarations must preserve the event brand.
bus.emit(new Other("wrong brand"));

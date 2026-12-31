import {
  BusEvent,
  defineEvent,
  EventBus,
  type EventClass,
  type NewableBusEvent,
  type ReadonlyEventBus,
  createChannel,
  toAsyncIterable,
  toReadableStream,
} from "@codemonument/event-bus-core";

class Message extends BusEvent<string, "message"> {}
class Other extends BusEvent<string, "other"> {}

const bus = new EventBus<Message>();
const received: string[] = [];
const view: ReadonlyEventBus<Message> = bus;
const route: EventClass<Message> = Message;
const MessageCtor: NewableBusEvent<Message> = Message;
view.on(route, (payload) => received.push(payload));
bus.emit(new MessageCtor("hello"));
if (received.length !== 1 || received[0] !== "hello") {
  throw new Error("Expected one message from the installed package");
}

// @ts-expect-error The emitted declarations must preserve the event brand.
bus.emit(new Other("wrong brand"));

const values = createChannel<number>();
const reader = toReadableStream(values).getReader();
const iterator = toAsyncIterable(values)[Symbol.asyncIterator]();
values.emit(42);
if ((await reader.read()).value !== 42 || (await iterator.next()).value !== 42) {
  throw new Error("Expected both adapters to receive the same value");
}
await reader.cancel();
await iterator.return?.();

export class Saved extends defineEvent("draft.saved")<string> {}
const saved = new Saved("42");
const id: "draft.saved" = saved.id;
if (Saved.id !== id || id !== "draft.saved") throw new Error("Missing stable event ID");

class Calculate extends BusEvent<number, "calculate", number> {}
const calculations = new EventBus<Calculate>();
calculations.on(Calculate, (n) => n.toString());
calculations.handleTyped(Calculate, async (n) => n * 2);
calculations.handleTypedOnce(Calculate, (n) => n + 1);
class Special extends Calculate {}
if ((await calculations.emitSettled(new Special(4))).length) throw new Error("Inherited result");
const [result, extra] = await calculations.emitSettled(new Calculate(4));
if (result.status !== "fulfilled" || result.value !== 8) throw new Error("Missing handler result");
if (extra.status !== "fulfilled" || extra.value !== 5) throw new Error("Missing one-shot result");
if (calculations.listenerCount() !== 2) throw new Error("Leaked handler");
// @ts-expect-error The emitted declarations must enforce the result type.
calculations.handleTypedOnce(Calculate, () => "wrong");

// Migrated Core 2 group with a bound method and a shared lifetime.
const group = new AbortController();
const model = {
  text: "",
  update(text: string) {
    this.text = text;
  },
};
bus.on(Message, model.update.bind(model), { signal: group.signal });
bus.once(Message, () => {}, { signal: group.signal });
bus.emit(new Message("before"));
group.abort();
bus.emit(new Message("after"));
if (model.text !== "before" || bus.listenerCount() !== 1) throw new Error("Group migration failed");

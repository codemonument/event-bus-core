import { defineEvent, EventBus } from "@codemonument/event-bus-core";
import {
  createEventCodec,
  withTransport,
  messagePortTransport,
} from "@codemonument/event-bus-transport";
import { nodeWorkerTransport, nodeIpcTransport } from "@codemonument/event-bus-transport/node";
import { checkEndpointContract } from "@codemonument/event-bus-transport/testing";
class Saved extends defineEvent("saved")<string> {}
const codec = createEventCodec([
  { event: Saved, validate: (v): v is string => typeof v === "string" },
]);
const bus = new EventBus<Saved>();
const t = withTransport(bus, codec);
let received = false;
bus.once(Saved, (value) => {
  received = value === "ok";
});
await t.receive(codec.encode(new Saved("ok")));
if (
  !received ||
  typeof nodeWorkerTransport !== "function" ||
  typeof nodeIpcTransport !== "function"
)
  throw new Error("Missing transport API");
const { port1, port2 } = new MessageChannel();
try {
  {
    using connection = new DisposableStack();
    connection.defer(t.connect(messagePortTransport(port1)));
    using saves = bus.on(Saved, () => {});
    if (bus.listenerCount() !== 2) throw new Error("Missing scoped subscriptions");
  }
  if (bus.listenerCount() !== 0) throw new Error("Leaked scoped subscriptions");
  await checkEndpointContract(messagePortTransport(port1), messagePortTransport(port2));
} finally {
  port1.close();
  port2.close();
}
t.dispose();
t.dispose();

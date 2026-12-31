import { responder } from "./events.mjs";
import { messagePortTransport } from "@codemonument/event-bus-transport";

self.addEventListener("message", (event) => {
  const [port] = event.ports;
  if (event.data !== "connect" || !port || !event.source || event.origin !== self.location.origin)
    return;
  const stop = responder(messagePortTransport(port));
  port.addEventListener("close", stop, { once: true });
  port.postMessage({ id: "pong", payload: "ready" });
});

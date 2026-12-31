import { EventBus } from "@codemonument/event-bus-core";
import {
  withTransport,
  messagePortTransport,
  broadcastChannelTransport,
  workerTransport,
} from "@codemonument/event-bus-transport";
import { codec, Pong, responder, exchange } from "./events.mjs";

export async function connectServiceWorker() {
  await navigator.serviceWorker.register("./service-worker.mjs", { type: "module" });
  const registration = await navigator.serviceWorker.ready;
  const bus = new EventBus();
  const transport = withTransport(bus, codec);
  let disconnect = () => {};
  function reconnect() {
    disconnect();
    const { port1, port2 } = new MessageChannel();
    const stop = transport.connect(messagePortTransport(port1));
    disconnect = () => {
      stop();
      port1.close();
    };
    registration.active.postMessage("connect", [port2]);
  }
  navigator.serviceWorker.addEventListener("controllerchange", reconnect);
  reconnect();
  return {
    bus,
    reconnect,
    close() {
      navigator.serviceWorker.removeEventListener("controllerchange", reconnect);
      disconnect();
    },
  };
}

export async function exchangeWithWorker() {
  const worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
  const bus = new EventBus();
  const stop = withTransport(bus, codec).connect(workerTransport(worker));
  try {
    return await exchange(bus);
  } finally {
    stop();
    worker.terminate();
  }
}

export async function exchangeOverBroadcast(name) {
  // Put the responder in another same-origin tab to split the two sides.
  const receiver = new BroadcastChannel(name);
  const detach = responder(broadcastChannelTransport(receiver));
  const sender = new BroadcastChannel(name);
  const bus = new EventBus();
  const stop = withTransport(bus, codec).connect(broadcastChannelTransport(sender));
  try {
    return await exchange(bus);
  } finally {
    stop();
    detach();
    receiver.close();
    sender.close();
  }
}

export async function exchangeOverPorts() {
  const { port1, port2 } = new MessageChannel();
  const detach = responder(messagePortTransport(port2));
  const bus = new EventBus();
  const stop = withTransport(bus, codec).connect(messagePortTransport(port1));
  try {
    return await exchange(bus);
  } finally {
    stop();
    detach();
    port1.close();
    port2.close();
  }
}

export async function exchangeWithServiceWorker(beforeReconnect) {
  const client = await connectServiceWorker();
  const ready = () => new Promise((resolve) => client.bus.once(Pong, resolve));
  try {
    const responses = [await ready(), await exchange(client.bus)];
    await beforeReconnect?.();
    const next = ready();
    client.reconnect();
    responses.push(await next, await exchange(client.bus));
    return responses;
  } finally {
    client.close();
  }
}

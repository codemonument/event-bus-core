import { fork } from "node:child_process";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import { EventBus } from "@codemonument/event-bus-core";
import { withTransport } from "@codemonument/event-bus-transport";
import { nodeIpcTransport, nodeWorkerTransport } from "@codemonument/event-bus-transport/node";
import { codec, exchange } from "./events.mjs";

const peer = new URL("./node.mjs", import.meta.url);

async function roundTrip(source, endpoint) {
  const bus = new EventBus();
  const stop = withTransport(bus, codec).connect(endpoint);
  const lifetime = new AbortController();
  const timeout = setTimeout(() => lifetime.abort(), 5000);
  try {
    const exited = once(source, "exit", { signal: lifetime.signal }).then(() => {
      throw new Error("Peer exited before replying");
    });
    return await Promise.race([exchange(bus), exited]);
  } finally {
    clearTimeout(timeout);
    lifetime.abort();
    stop();
  }
}

export async function exchangeWithThread() {
  const worker = new Worker(peer);
  try {
    return await roundTrip(worker, nodeWorkerTransport(worker));
  } finally {
    await worker.terminate();
  }
}

export async function exchangeWithChild() {
  const child = fork(peer);
  try {
    return await roundTrip(child, nodeIpcTransport(child));
  } finally {
    child.kill();
  }
}

if (import.meta.main) {
  console.log("Worker", await exchangeWithThread());
  console.log("Child IPC", await exchangeWithChild());
}

import { createChannel } from "../packages/core/lib/channel.ts";
import { EventBus } from "../packages/core/lib/event-bus/event-bus.ts";
import assert from "node:assert/strict";

if (!global.gc) throw new Error("Run node --expose-gc benchmarks/subscriptions.ts");

import { BusEvent } from "#core";
class Event extends BusEvent<void> {}
const listener = () => {};
const count = 40_000;

function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(1);
}

console.log(process.version, "ns/registration and live heap bytes/registration");
for (const mode of ["channel", "on"]) {
  const times = [];
  const heap = [];
  for (let pass = 0; pass < 15; pass++) {
    const bus = mode === "channel" ? createChannel() : new EventBus();
    const add = !(bus instanceof EventBus)
      ? () => bus.subscribe(listener)
      : () => bus.on(Event, listener);
    const handles = Array.from<() => void>({ length: count });
    global.gc();
    const before = process.memoryUsage().heapUsed;
    const start = performance.now();
    for (let i = 0; i < count; i++) handles[i] = add();
    const ns = ((performance.now() - start) * 1e6) / count;
    global.gc();
    const bytes = (process.memoryUsage().heapUsed - before) / count;
    if (pass >= 4) {
      times.push(ns);
      heap.push(bytes);
    }
    for (const off of handles) off();
    assert.equal(bus.listenerCount(), 0);
  }
  console.log(mode, median(times), median(heap));
}

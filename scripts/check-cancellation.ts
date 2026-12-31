import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { BusEvent, EventBus } from "#core";

class Task extends BusEvent<Uint8Array, unknown, Uint8Array> {}
const bus = new EventBus();
const shared = new Promise<Uint8Array>(() => {});
bus.handleTyped(Task, () => shared);
bus.handleTyped(Task, () => new Uint8Array(1024));
async function cancel() {
  const controller = new AbortController();
  const event = new Task(new Uint8Array(1024));
  const pending = bus.emitSettled(event, { signal: controller.signal });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  return new WeakRef(event);
}
const refs = [];
for (let i = 0; i < 20; i++) refs.push(await cancel());
for (let i = 0; i < 5; i++) {
  await setImmediate();
  global.gc!();
}
assert.ok(refs.filter((ref) => ref.deref()).length <= 1, "Cancelled emissions retained events");
assert.equal(bus.listenerCount(), 2);

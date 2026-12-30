import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { build } from "vite-plus";
import { EventBus } from "../packages/core/lib/event-bus/event-bus.ts";
import { IndexedBus } from "./indexed-bus.mjs";

class Base {
  payload = 1;
}
class Miss {}
const buses = [EventBus, IndexedBus];

function exercise(Bus) {
  class Child extends Base {}
  class Other {}
  class Custom {
    static [Symbol.hasInstance](event) {
      return event instanceof Other;
    }
  }
  const log = [];
  const first = new Child();
  const controller = new AbortController();
  const bus = new Bus({
    onListenerError: (error, event) => log.push(error.message, event === first),
  });
  bus.on(Base, (payload) => log.push(payload));
  bus.subscribe((event) => log.push(event.constructor.name));
  bus.once(Child, () => {
    bus.emit(new Other());
    bus.emit(new Child());
    controller.abort();
    off();
    bus.on(Base, () => log.push("late"));
    throw new Error("failed");
  });
  const off = bus.on(Child, () => log.push("removed"));
  bus.on(Base, () => log.push("aborted"), { signal: controller.signal });
  bus.on(Custom, () => log.push("custom"));
  bus.on(Child, () => log.push("child"));
  bus.emit(first);
  assert.deepEqual(log, [
    1,
    "Child",
    "failed",
    true,
    "child",
    "Other",
    "custom",
    1,
    "Child",
    "child",
    "late",
  ]);
}

function changedMatch(Bus, mutate) {
  class Other {}
  const bus = new Bus();
  let calls = 0;
  bus.subscribe((event) => mutate(event, Other));
  bus.on(Other, () => calls++);
  bus.emit(new Base());
  return calls;
}

for (const Bus of buses) exercise(Bus);
// Document the counterexample so performance alone cannot justify shipping.
for (const mutate of [
  (_, Other) => Object.defineProperty(Other, Symbol.hasInstance, { value: () => true }),
  (event, Other) => Object.setPrototypeOf(event, Other.prototype),
]) {
  assert.deepEqual(
    buses.map((Bus) => changedMatch(Bus, mutate)),
    [1, 0],
  );
}

function batch(Bus, types, mode, iterations) {
  const bus = new Bus();
  let calls = 0;
  const count = () => calls++;
  for (const type of types) bus.on(type, count);
  if (mode === "mixed") {
    bus.subscribe(count);
    bus.on(Base, count);
  }
  const events = types.map((Type) => new Type());
  const miss = new Miss();
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    const index = i % types.length;
    if (mode === "churn") bus.on(types[index], count)();
    else bus.emit(mode === "miss" ? miss : events[index]);
  }
  const elapsed = performance.now() - start;
  const hits = { hit: 1, miss: 0, mixed: 3, churn: 0, dense: types.length };
  assert.equal(calls, iterations * hits[mode]);
  return Math.round((elapsed * 1e6) / iterations);
}

console.log("registrations mode current indexed (ns/op)");
for (const size of [1, 16, 128, 1024]) {
  const types = Array.from({ length: size }, () => class extends Base {});
  for (const mode of ["hit", "miss", "mixed", "churn", "dense"]) {
    const registrations = mode === "dense" ? Array(size).fill(types[0]) : types;
    const iterations = mode === "churn" ? 20000 : Math.max(4096, Math.ceil(100000 / size));
    const samples = buses.map(() => []);
    for (let round = 0; round < 9; round++) {
      for (const index of round % 2 ? [1, 0] : [0, 1]) {
        const time = batch(buses[index], registrations, mode, iterations);
        if (round >= 2) samples[index].push(time);
      }
    }
    console.log(size, mode, ...samples.map((values) => values.sort((a, b) => a - b)[3]));
  }
}

for (const entry of ["packages/core/lib/event-bus/event-bus.ts", "benchmarks/indexed-bus.mjs"]) {
  const [{ output }] = await build({
    configFile: false,
    logLevel: "error",
    build: { write: false, lib: { entry, formats: ["es"] } },
  });
  console.log(
    entry,
    gzipSync(
      output
        .filter((file) => file.type === "chunk")
        .map((file) => file.code)
        .join(""),
    ).length,
    "bytes gzip",
  );
}

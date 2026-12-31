import assert from "node:assert/strict";
import { EventBus, type EventBusOptions } from "../packages/core/lib/event-bus/event-bus.ts";
import { BusEvent } from "#core";
type BusClass = new (options?: EventBusOptions) => EventBus;
type Mutation = (event: object, Other: typeof Miss) => void;
class AdaptiveBus extends EventBus {
  constructor(options?: EventBusOptions) {
    super({ ...options, routing: "adaptive" });
  }
}

class Base extends BusEvent<number> {
  constructor() {
    super(1);
  }
}
class Miss extends BusEvent<void> {}
const buses = [EventBus, AdaptiveBus];

function exercise(Bus: BusClass, padding: number) {
  class Child extends Base {}
  class Other extends BusEvent<void> {}
  class Custom extends BusEvent<void> {
    static [Symbol.hasInstance](event: unknown) {
      return event instanceof Other;
    }
  }
  const log: unknown[] = [];
  const first = new Child();
  const controller = new AbortController();
  const bus = new Bus({
    onListenerError: (error, event) =>
      log.push(error instanceof Error ? error.message : String(error), event === first),
  });
  for (let i = 0; i < padding; i++)
    bus.on(class extends BusEvent<void> {}, () => log.push("unexpected"));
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

function changedMatch(Bus: BusClass, mutate: Mutation) {
  class Other extends BusEvent<void> {}
  const bus = new Bus();
  let calls = 0;
  for (let i = 0; i < 16; i++) bus.on(class extends BusEvent<void> {}, () => calls++);
  bus.subscribe((event) => mutate(event, Other));
  bus.on(Other, () => calls++);
  bus.emit(new Base());
  return calls;
}

function exerciseTransition(Bus: BusClass) {
  class Start extends BusEvent<void> {}
  class Next extends BusEvent<void> {}
  const bus = new Bus();
  const log: unknown[] = [];
  const remove: (() => void)[] = [];
  bus.subscribe((event) => {
    log.push(event.constructor.name);
    if (event instanceof Start) {
      bus.emit(new Next());
      for (let i = 0; i < 16; i++)
        remove.push(bus.on(class extends BusEvent<void> {}, () => log.push("unexpected")));
      bus.on(Start, () => log.push("late"));
    }
  });
  bus.once(Next, () => {
    for (const off of remove) off();
    cancel();
    bus.emit(new Next());
    bus.on(Next, () => log.push("added"));
  });
  const cancel = bus.on(Next, () => log.push("cancelled"));
  bus.on(Next, () => log.push("kept"));
  bus.emit(new Start());
  assert.deepEqual(log, ["Start", "Next", "kept", "Next", "kept", "added"]);
}

function freshBus(Bus: BusClass, types: (typeof Base)[], mode: "setup" | "first") {
  const size = Math.ceil(8192 / types.length);
  const event = new types[0]();
  let calls = 0;
  const count = () => calls++;
  const beforeSetup = performance.now();
  const instances = Array.from({ length: size }, () => {
    const bus = new Bus();
    for (const type of types) bus.on(type, count);
    return bus;
  });
  const start = performance.now();
  for (const bus of instances) bus.emit(event);
  const elapsed = performance.now() - start;
  assert.equal(calls, size);
  return Math.round(((mode === "setup" ? start - beforeSetup : elapsed) * 1e6) / size);
}

for (const Bus of buses) {
  exerciseTransition(Bus);
  exercise(Bus, 0);
  exercise(Bus, 16);
}
// Unsupported mutations distinguish indexed dispatch from a full scan.
for (const mutate of [
  (_, Other) => Object.defineProperty(Other, Symbol.hasInstance, { value: () => true }),
  (event, Other) => Object.setPrototypeOf(event, Other.prototype),
] satisfies Mutation[]) {
  assert.deepEqual(
    buses.map((Bus) => changedMatch(Bus, mutate)),
    [1, 0],
  );
}

function batch(
  Bus: BusClass,
  types: (typeof Base)[],
  mode: "hit" | "miss" | "mixed" | "churn" | "dense",
  iterations: number,
) {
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
  bus.emit(miss); // Prime both modes before measuring steady-state dispatch.
  calls = 0;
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

console.log("registrations mode linear adaptive (ns/op)");
for (const size of [1, 8, 15, 16, 32, 128, 1024]) {
  const types = Array.from({ length: size }, () => class extends Base {});
  for (const mode of ["setup", "first", "hit", "miss", "mixed", "churn", "dense"] as const) {
    const registrations = mode === "dense" ? Array(size).fill(types[0]) : types;
    const iterations = mode === "churn" ? 20000 : Math.max(4096, Math.ceil(100000 / size));
    const samples: number[][] = buses.map(() => []);
    for (let round = 0; round < 9; round++) {
      for (let offset = 0; offset < buses.length; offset++) {
        const index = (round + offset) % buses.length;
        const time =
          mode === "first" || mode === "setup"
            ? freshBus(buses[index], types, mode)
            : batch(buses[index], registrations, mode, iterations);
        if (round >= 2) samples[index].push(time);
      }
    }
    console.log(size, mode, ...samples.map((values) => values.sort((a, b) => a - b)[3]));
  }
}

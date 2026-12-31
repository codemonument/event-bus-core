import { native, channel } from "./native.ts";
import assert from "node:assert/strict";
import { rxjs, type Mode } from "./rxjs.ts";

if (!global.gc) throw new Error("Run with node --expose-gc benchmarks/run.ts");

const counts = [0, 1, 10, 100, 1000];
const samples = 7;
const warmups = 2;

function median(measure: () => number) {
  const values = Array.from({ length: samples }, () => measure());
  return values.sort((a, b) => a - b)[Math.floor(samples / 2)];
}

function time(operation: () => void, iterations: number) {
  function batch() {
    const start = process.hrtime.bigint();
    for (let i = 0; i < iterations; i++) operation();
    return Number(process.hrtime.bigint() - start) / iterations;
  }
  for (let i = 0; i < warmups; i++) batch();
  return median(batch);
}

type Adapter = typeof rxjs | typeof native | typeof channel;
function dispatch(adapter: Adapter, count: number, mode: Mode) {
  const bus = adapter.create(mode);
  let calls = 0;
  const stops = Array.from({ length: count }, () => bus.subscribe(() => calls++));
  const iterations = Math.ceil(1_000_000 / Math.max(1, count));
  const ns = time(bus.emit, iterations);
  assert.equal(calls, mode === "miss" ? 0 : count * iterations * (samples + warmups));
  for (const stop of stops) stop();
  const before = calls;
  bus.emit();
  assert.equal(calls, before);
  return ns;
}

function churn(adapter: Adapter, count: number) {
  const bus = adapter.create("hit");
  let calls = 0;
  const listener = () => calls++;
  const stops = Array.from({ length: count }, () => bus.subscribe(() => listener()));
  const ns = time(() => bus.subscribe(listener)(), 20_000);
  bus.emit();
  assert.equal(calls, count);
  for (const stop of stops) stop();
  return ns;
}

function heap() {
  global.gc!();
  return process.memoryUsage().heapUsed;
}

function memory(adapter: Adapter, count: number) {
  // Amortize GC noise across many live buses. Keep handles reachable until teardown.
  const size = Math.min(10_000, Math.ceil(20_000 / Math.max(1, count)));
  function batch() {
    const before = heap();
    const entries = Array.from({ length: size }, () => {
      const bus = adapter.create("hit");
      const stops = Array.from({ length: count }, () => bus.subscribe(() => {}));
      return { bus, stops };
    });
    const delta = heap() - before;
    for (const { bus, stops } of entries) {
      for (const stop of stops) stop();
      bus.emit();
    }
    return delta / size;
  }
  batch();
  return median(batch);
}

console.log(
  `Node ${process.version} · ${process.platform} ${process.arch} · V8 ${process.versions.v8}\n`,
);
for (const adapter of [rxjs, native, channel]) {
  console.log(`## ${adapter.name}\n`);
  console.log(
    "| Listeners | All ns/emit | Hit ns/emit | Miss ns/emit | Subscribe + unsubscribe ns/pair | Live heap B/bus |",
  );
  console.log("| ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const count of counts) {
    const times = (["all", "hit", "miss"] as const).map((mode) => dispatch(adapter, count, mode));
    const values = [...times, churn(adapter, count), memory(adapter, count)];
    console.log(`| ${count} | ${values.map((n) => n.toFixed(1)).join(" | ")} |`);
  }
}

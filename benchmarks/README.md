# Event bus benchmarks

From the repository root, use Bun for the existing locked dependencies and Node
with native TypeScript stripping for the measurement.

```sh
bun install --frozen-lockfile
node --expose-gc benchmarks/run.mjs
```

[Measured baseline](./baseline-1.3.1.md) for tag `1.3.1` (`43d7373`, RxJS 7.8.1)
on an AMD Ryzen Threadripper 1920X. Compare repeated runs on the same idle
machine and Node version. The runner checks callback counts, with no speed or
memory thresholds.

- **All / Hit / Miss** measure one synchronous emit with the indicated number
  of unfiltered listeners, matching Ping subscriptions or nonmatching Ping
  subscriptions receiving a Pong on the bus. Zero listeners measures empty
  dispatch in each case. Each batch reuses one event and emits
  `ceil(1,000,000 / max(1, listeners))` times.
- **Subscribe + unsubscribe** measures adding one Ping subscription and
  immediately removing it while the listed listeners remain active. Each
  batch includes 20,000 pairs and creates the filtered stream per pair.
- **Live heap** estimates bytes per bus before first emit, including the
  adapter, event, Ping listeners, unsubscribe handles and tracking arrays.
  Each batch measures the change in Node's `heapUsed` after forced GC across
  `min(10,000, ceil(20,000 / max(1, listeners)))` buses. GC and JIT activity
  can affect the estimate. This measures neither peak allocation nor leaks.

Each cell reports the median of seven batches after two timing warmups or
one heap warmup. For EventBus or Channel, add a direct-import adapter alongside
[rxjs.mjs](./rxjs.mjs) and include it in the adapter list in [run.mjs](./run.mjs).
Each `create(mode)` must return a fresh bus with a standalone `emit()` function
and `subscribe(listener)` returning a teardown function. Use the same delivery
semantics and document any filtering implemented by the adapter.

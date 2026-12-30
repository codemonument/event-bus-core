# Event bus benchmarks

From the repository root, use Bun for the existing locked dependencies and Node
with native TypeScript stripping for the measurement.

```sh
bun install --frozen-lockfile
bun run build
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
one heap warmup. The runner compares the legacy RxJS bus, the native EventBus and a Channel with manual instanceof filtering for Hit and Miss.

## Indexed routing experiment

Run `node benchmarks/routing.mjs` after installing the locked dependencies.
Both implementations use the source EventBus FIFO. The experimental subclass
keeps one internal subscription, looks up listener sets along the prototype
chain and sorts candidates by registration order. Raw listeners and classes
with custom instanceof at registration share an unconditional bucket.
The prototype lives outside the published packages.

The runner checks inheritance, mixed registration order, nested cross-type
FIFO, once, error reporting, removal, abort and late subscriptions. It also
asserts two known differences. An earlier listener can change the event's
prototype or install Symbol.hasInstance on a previously unrelated class.
The current bus delivers to the newly matching listener in both cases.
The index has already excluded it. Rechecking selected candidates cannot
recover these missing matches.

Each row measures nanoseconds per emit or per on/off pair (churn). The size
counts typed registrations, one per distinct class except in dense, where
all registrations match one class. Hit cycles through instances, miss reuses
an unrelated instance, and mixed adds one raw and one base-class listener
to hit. Churn cycles through already registered types. Each batch builds a
fresh bus outside the timer and verifies callback counts afterwards. The
runner alternates implementation order and reports seven-batch medians after
two warmups, with 20,000 pairs or max(4,096, ceil(100,000 / size)) emits.

Sample on 9304aae, Node 26.15.1, AMD Ryzen Threadripper 1920X.
Each cell shows current / indexed in ns per operation.

| Size | Hit | Miss | Mixed | Churn | Dense |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 146 / 289 | 135 / 214 | 219 / 509 | 102 / 122 | 159 / 328 |
| 16 | 1018 / 395 | 943 / 232 | 1078 / 628 | 97 / 144 | 1086 / 1397 |
| 128 | 6872 / 371 | 6806 / 231 | 7396 / 678 | 100 / 160 | 7815 / 8364 |
| 1024 | 51524 / 449 | 49928 / 204 | 52397 / 705 | 84 / 249 | 69606 / 73037 |

Vite ES library builds from source measured 603 bytes gzip for EventBus
and 980 for IndexedBus (+377 including the subclass and error handling).
The separate published-entry bundle check measured 591 bytes for EventBus.

**Recommendation** Keep the current dispatcher. Sparse matches benefit
substantially at high type counts, but small buses, dense matches and
subscription churn regress, and both dynamic matches above are lost.
Only revisit indexing with an explicit stable-matching contract. A future
listenerCount implementation must count live user registrations across
buckets and exclude the internal FIFO subscription.

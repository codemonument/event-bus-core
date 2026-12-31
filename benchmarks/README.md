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

## EventBus routing

Run `node benchmarks/routing.mjs` to compare the default linear mode with
`new EventBus({ routing: "adaptive" })` using the same core source. The runner
checks callback counts, inheritance, mixed registration order, nested FIFO,
once, error reporting, removal, abort and late subscriptions. It also checks
the two [unsupported mutations](../packages/core/README.md#stable-event-types)
that can cause the index to miss a newly matching class.

The size is the number of typed registrations. Each has a distinct class
except in dense, where all registrations match the same class. Setup times
construction plus all registrations per bus. First times one matching emit
per fresh bus after setup. Both use ceil(8192 / size) buses. Other modes prime
the bus with a miss before timing. Hit cycles through instances, miss reuses
an unrelated instance, and mixed adds a raw listener and a base-class listener
to hit. With 15 leaf classes the base class brings mixed to the current
threshold of 16 distinct prototypes. Churn adds and removes one listener for
an existing type per operation.

The runner alternates measurement order and reports seven-batch medians after
two warmups, with 20,000 pairs or max(4,096, ceil(100,000 / size)) emits for
steady-state measurements. Compare repeated runs on the same machine.

Sample on Node 26.15.1, AMD Ryzen Threadripper 1920X. Each cell shows
linear / adaptive in nanoseconds per operation.

| Size | Setup | First | Hit | Miss | Mixed | Churn | Dense |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 862 / 1760 | 205 / 376 | 160 / 176 | 146 / 168 | 235 / 247 | 92 / 325 | 151 / 164 |
| 8 | 706 / 3090 | 626 / 1245 | 516 / 537 | 491 / 503 | 600 / 631 | 89 / 325 | 572 / 590 |
| 15 | 1186 / 5380 | 1033 / 2118 | 890 / 945 | 864 / 866 | 993 / 631 | 79 / 324 | 1002 / 1026 |
| 16 | 1305 / 6054 | 1117 / 629 | 968 / 358 | 883 / 192 | 1014 / 608 | 84 / 342 | 1093 / 1097 |
| 32 | 2295 / 11429 | 1984 / 708 | 1861 / 373 | 1772 / 198 | 1835 / 607 | 79 / 323 | 2022 / 2008 |
| 128 | 8059 / 42792 | 6921 / 980 | 6917 / 393 | 6488 / 190 | 6205 / 616 | 77 / 329 | 8138 / 7898 |
| 1024 | 62235 / 347090 | 54733 / 1554 | 53947 / 381 | 51321 / 221 | 48454 / 697 | 76 / 365 | 59693 / 60686 |

With 1024 types and one match per emit, the measured setup overhead pays
for itself after about six emits without subscription changes. Use linear
routing for frequent registration changes or when most listeners match.
The published-entry bundle check measured 1081 bytes gzip for EventBus
(previously 613 on 3bd9721) and 526 for createChannel (previously 486).
The EventBus bundle includes both modes even when using the default.

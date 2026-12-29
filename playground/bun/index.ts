import { strict as assert } from "node:assert";
import { BusEvent, EventBus } from "@codemonument/event-bus-core";
import { withRxJS } from "@codemonument/event-bus-rxjs";
import { distinctUntilChanged, map, take } from "rxjs";

class GainChanged extends BusEvent<{ gain: number }, "gain"> {}
const events = new EventBus<GainChanged>();
const audit: number[] = [];
const off = events.on(GainChanged, ({ gain }) => audit.push(gain));

const displayed: number[] = [];
const subscription = withRxJS(events)
  .on$(GainChanged)
  .pipe(
    map(({ gain }) => gain),
    distinctUntilChanged(),
    take(2),
  )
  .subscribe((gain) => displayed.push(gain));

for (const gain of [1, 1, 2, 3]) events.emit(new GainChanged({ gain }));
off();
assert.deepEqual(audit, [1, 1, 2, 3]);
assert.deepEqual(displayed, [1, 2]);
assert.ok(subscription.closed);
console.log({ audit, displayed });

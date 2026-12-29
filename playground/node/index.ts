import { strict as assert } from "node:assert";
import { BusEvent, EventBus } from "@codemonument/event-bus-core";
import { snapshotAndUpdates } from "./live.ts";

class RoomAdded extends BusEvent<string, "added"> {}
class RoomRemoved extends BusEvent<string, "removed"> {}
const events = new EventBus<RoomAdded | RoomRemoved>();
const rooms = new Set<string>();
const stopAdding = events.on(RoomAdded, (name) => rooms.add(name));
const stopRemoving = events.on(RoomRemoved, (name) => rooms.delete(name));

const controller = new AbortController();
const live = snapshotAndUpdates(() => [...rooms], events, controller.signal);
const first = await live.next();
assert.deepEqual(first.value, { type: "snapshot", value: [] });

// Both changes arrive before the client asks for the next update.
events.emit(new RoomAdded("North"));
events.emit(new RoomRemoved("North"));
for (const event of [RoomAdded, RoomRemoved]) {
  const update = await live.next();
  assert.ok(update.value?.type === "update" && update.value.value instanceof event);
  console.log(update.value.value.type, update.value.value.payload);
}

const pending = live.next();
controller.abort();
assert.equal((await pending).done, true);
stopAdding();
stopRemoving();

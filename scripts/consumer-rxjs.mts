import { BusEvent, createChannel, EventBus } from "@codemonument/event-bus-core";
import { EventBusRxJS, withRxJS, toObservable } from "@codemonument/event-bus-rxjs";
import { map, take } from "rxjs";

class Message extends BusEvent<string, "message"> {}
class Other extends BusEvent<string, "other"> {}
const bus = new EventBus<Message>();
const view = withRxJS(bus);
const seen: string[] = [];
view
  .on$(Message)
  .pipe(
    map((text) => text.toUpperCase()),
    take(1),
  )
  .subscribe((text) => seen.push(text));
bus.emit(new Message("first"));
bus.emit(new Message("ignored"));
const channel = createChannel<string>();
toObservable(channel)
  .pipe(take(1))
  .subscribe((text) => seen.push(text));
channel.emit("second");
const legacy = new EventBusRxJS<Message>();
legacy
  .on$(Message)
  .pipe(take(1))
  .subscribe((text) => seen.push(text));
legacy.emit(new Message("third"));
if (seen.join() !== "FIRST,second,third") throw new Error("Broken RxJS adapter");
// @ts-expect-error The adapter must preserve the branded event contract.
view.on$(Other);

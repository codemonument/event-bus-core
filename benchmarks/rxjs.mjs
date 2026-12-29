import { EventBusRxJS } from "../packages/rxjs/mod.ts";

// Node's type stripping cannot load the parameter property in BusEvent.
// on$ uses instanceof and reads payload, so use two distinct JS event classes.
export class Ping {
  type = "Ping";
  payload = 1;
}
export class Pong {
  type = "Pong";
  payload = 1;
}

export const rxjs = {
  name: "EventBusRxJS",
  create(mode) {
    const bus = new EventBusRxJS();
    const event = mode === "miss" ? new Pong() : new Ping();
    return {
      emit: () => bus.emit(event),
      subscribe(listener) {
        const stream = mode === "all" ? bus.eventStreamAsObservable() : bus.on$(Ping);
        const subscription = stream.subscribe(listener);
        return () => subscription.unsubscribe();
      },
    };
  },
};

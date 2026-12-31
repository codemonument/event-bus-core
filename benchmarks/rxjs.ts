import { EventBusRxJS } from "../packages/rxjs/mod.ts";

import { BusEvent } from "#core";
export type Mode = "hit" | "miss" | "all";
export class Ping extends BusEvent<number> {
  constructor() {
    super(1);
  }
}
export class Pong extends BusEvent<number> {
  constructor() {
    super(1);
  }
}
export const rxjs = {
  name: "EventBusRxJS",
  create(mode: Mode) {
    const bus = new EventBusRxJS();
    const event = mode === "miss" ? new Pong() : new Ping();
    return {
      emit: () => bus.emit(event),
      subscribe(listener: (value: unknown) => void) {
        const stream: import("rxjs").Observable<unknown> =
          mode === "all" ? bus.eventStreamAsObservable() : bus.on$(Ping);
        const subscription = stream.subscribe(listener);
        return () => subscription.unsubscribe();
      },
    };
  },
};

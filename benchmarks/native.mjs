import { EventBus } from "../packages/core/lib/event-bus/event-bus.ts";
import { createChannel } from "../packages/core/lib/channel.ts";
import { Ping, Pong } from "./rxjs.mjs";

export const native = {
  name: "EventBus",
  create(mode) {
    const bus = new EventBus();
    const event = mode === "miss" ? new Pong() : new Ping();
    return {
      emit: () => bus.emit(event),
      subscribe: (listener) => (mode === "all" ? bus.subscribe(listener) : bus.on(Ping, listener)),
    };
  },
};

export const channel = {
  name: "Channel (manual instanceof filter)",
  create(mode) {
    const source = createChannel();
    const event = mode === "miss" ? new Pong() : new Ping();
    return {
      emit: () => source.emit(event),
      subscribe: (listener) =>
        source.subscribe(
          mode === "all"
            ? listener
            : (value) => {
                if (value instanceof Ping) listener(value.payload);
              },
        ),
    };
  },
};

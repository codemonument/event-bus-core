import { EventBus } from "../packages/core/lib/event-bus/event-bus.ts";
import { createChannel } from "../packages/core/lib/channel.ts";
import { Ping, Pong, type Mode } from "./rxjs.ts";

export const native = {
  name: "EventBus",
  create(mode: Mode) {
    const bus = new EventBus();
    const event = mode === "miss" ? new Pong() : new Ping();
    return {
      emit: () => bus.emit(event),
      subscribe: (listener: (value: unknown) => void) =>
        mode === "all" ? bus.subscribe(listener) : bus.on(Ping, listener),
    };
  },
};

export const channel = {
  name: "Channel (manual instanceof filter)",
  create(mode: Mode) {
    const source = createChannel();
    const event = mode === "miss" ? new Pong() : new Ping();
    return {
      emit: () => source.emit(event),
      subscribe: (listener: (value: unknown) => void) =>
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

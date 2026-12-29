import { createChannel, type Channel, type ChannelOptions } from "../channel.ts";
import type { Subscribable, Unsubscribe } from "../subscribable.ts";
import type { AnyBusEvent } from "./bus-event.base.ts";

/** Only used for instanceof checks. Constructors may take arbitrary arguments. */
type EventClass<E> = abstract new (...args: never[]) => E;

/** Synchronous event bus. Nested emissions run after the current event's listeners. */
export class EventBus<Allowed extends AnyBusEvent = AnyBusEvent> implements Subscribable<Allowed> {
  private readonly events: Channel<Allowed>;

  constructor(options?: ChannelOptions<Allowed>) {
    this.events = createChannel<Allowed>(options);
  }

  emit(event: Allowed): void {
    this.events.emit(event);
  }

  /** Receive full events, including their class and payload. */
  subscribe(listener: (event: Allowed) => void): Unsubscribe {
    return this.events.subscribe(listener);
  }

  /** Receive payloads of matching events, including subclass instances. */
  on<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: E["payload"]) => void,
  ): Unsubscribe {
    return this.subscribe((event) => {
      if (event instanceof type) listener(event.payload);
    });
  }

  /** Unsubscribe before invoking the first matching callback. */
  once<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: E["payload"]) => void,
  ): Unsubscribe {
    const off = this.on(type, (payload) => {
      off();
      listener(payload);
    });
    return off;
  }
}

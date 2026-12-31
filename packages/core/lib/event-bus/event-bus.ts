import { createChannel, type Channel, type ChannelOptions } from "../channel.ts";
import type { Subscribable, SubscribeOptions, Unsubscribe } from "../subscribable.ts";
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

  /** Count all active on, once and subscribe registrations across event classes. */
  listenerCount(): number {
    return this.events.listenerCount();
  }

  /** Receive full events, including their class and payload. */
  subscribe(listener: (event: Allowed) => void, options?: SubscribeOptions): Unsubscribe {
    return this.events.subscribe(listener, options);
  }

  /** Receive payloads of matching events, including subclass instances. */
  on<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: E["payload"]) => void,
    options?: SubscribeOptions,
  ): Unsubscribe {
    return this.subscribe((event) => {
      if (event instanceof type) listener(event.payload);
    }, options);
  }

  /** Unsubscribe before invoking the first matching callback. */
  once<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: E["payload"]) => void,
    options?: SubscribeOptions,
  ): Unsubscribe {
    const off = this.on(
      type,
      (payload) => {
        off();
        listener(payload);
      },
      options,
    );
    return off;
  }
}

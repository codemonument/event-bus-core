import { RoutingIndex } from "./routing-index.ts";
import { createRoutedChannel, type ChannelOptions } from "../channel.ts";
import type { Subscribable, SubscribeOptions, Subscription } from "../subscribable.ts";
import type { AnyBusEvent, EventClass } from "./bus-event.base.ts";

/** Subscription-only view of a bus for consumers that should not emit events. */
export interface ReadonlyEventBus<Allowed extends AnyBusEvent = AnyBusEvent> extends Pick<
  EventBus<Allowed>,
  "subscribe" | "on" | "once"
> {}

export interface EventBusOptions<T = AnyBusEvent> extends ChannelOptions<T> {
  /** Opt in to prototype indexing for buses with many distinct event classes. */
  routing?: "linear" | "adaptive";
}

/** Synchronous event bus. Nested emissions run after the current event's listeners. */
export class EventBus<Allowed extends AnyBusEvent = AnyBusEvent> implements Subscribable<Allowed> {
  private readonly events;
  private readonly adaptive: boolean;

  constructor(options?: EventBusOptions<Allowed>) {
    this.adaptive = options?.routing === "adaptive";
    this.events = createRoutedChannel<Allowed>(
      options,
      this.adaptive ? new RoutingIndex<Allowed>() : undefined,
    );
  }

  emit(event: Allowed): void {
    this.events.emit(event);
  }

  /** Count all active on, once and subscribe registrations across event classes. */
  listenerCount(): number {
    return this.events.listenerCount();
  }

  /** Receive full events, including their class and payload. */
  subscribe(listener: (event: Allowed) => void, options?: SubscribeOptions): Subscription {
    return this.events.subscribe(listener, options);
  }

  /** Receive payloads of matching events, including subclass instances. */
  on<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: E["payload"]) => void,
    options?: SubscribeOptions,
  ): Subscription {
    const match = (event: Allowed) => {
      if (event instanceof type) listener(event.payload);
    };
    return this.adaptive
      ? this.events.subscribe(match, options, type)
      : this.subscribe(match, options);
  }

  /** Unsubscribe before invoking the first matching callback. */
  once<E extends Allowed>(
    type: EventClass<E>,
    listener: (payload: E["payload"]) => void,
    options?: SubscribeOptions,
  ): Subscription {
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

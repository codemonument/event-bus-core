import { RoutingIndex } from "./routing-index.ts";
import { createRoutedChannel, type ChannelOptions } from "../channel.ts";
import type { Subscribable, SubscribeOptions, Subscription } from "../subscribable.ts";
import type { AnyBusEvent, EventClass, ResultOf } from "./bus-event.base.ts";
import type { EmitSettledOptions, SettledResult, Collector } from "./settled.ts";
export type { EmitSettledOptions, SettledResult } from "./settled.ts";

type Handler<E extends AnyBusEvent> = (payload: E["payload"]) => HandlerResult<ResultOf<E>>;

// Preserve contextual void for existing callbacks such as value => array.push(value).
type HandlerResult<R> = [R] extends [void]
  ? [void] extends [R]
    ? void
    : R | PromiseLike<R>
  : R | PromiseLike<R>;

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

  constructor(options?: EventBusOptions<Allowed>) {
    this.events = createRoutedChannel<Allowed>(
      options,
      options?.routing === "adaptive" ? new RoutingIndex<Allowed>() : undefined,
    );
  }

  emit(event: Allowed): void {
    this.events.emit(event);
  }

  /** Await matching on/once handlers without blocking FIFO dispatch. */
  emitSettled<E extends Allowed>(
    event: E,
    options?: EmitSettledOptions,
  ): Promise<SettledResult<Awaited<ResultOf<E>>>[]> {
    return this.events.emitSettled(event, options) as Promise<
      SettledResult<Awaited<ResultOf<E>>>[]
    >;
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
    listener: Handler<NoInfer<E>>,
    options?: SubscribeOptions,
  ): Subscription {
    const match = (event: Allowed, collector?: Collector) => {
      if (!(event instanceof type)) return;
      if (collector) return collector.run(() => listener(event.payload));
      return listener(event.payload);
    };
    return this.events.subscribe(match, options, type);
  }

  /** Unsubscribe before invoking the first matching callback. */
  once<E extends Allowed>(
    type: EventClass<E>,
    listener: Handler<NoInfer<E>>,
    options?: SubscribeOptions,
  ): Subscription {
    const off = this.on(
      type,
      (payload) => {
        off();
        return listener(payload);
      },
      options,
    );
    return off;
  }
}

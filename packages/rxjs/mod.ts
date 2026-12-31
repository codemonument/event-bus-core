import { filter, map, Observable, Subject } from "rxjs";
import {
  type AnyBusEvent,
  type AsyncIterableOptions,
  type EventClass,
  type ReadonlyEventBus,
  type Subscribable,
  type Unsubscribe,
  toAsyncIterable,
} from "@codemonument/event-bus-core";

/** One source registration per observer, disposed by RxJS on unsubscribe. */
export function toObservable<T>(source: Subscribable<T>): Observable<T> {
  return new Observable<T>((observer) => source.subscribe((value) => observer.next(value)));
}

export interface RxEventStreams<Allowed extends AnyBusEvent> {
  on$<E extends Allowed>(type: EventClass<E>): Observable<E["payload"]>;
  eventStreamAsObservable(): Observable<Allowed>;
}

/** A read-only view over the same bus. Dispatch still uses the bus's FIFO queue. */
export function withRxJS<Allowed extends AnyBusEvent>(
  bus: ReadonlyEventBus<Allowed>,
): RxEventStreams<Allowed> {
  return {
    on$: (type) =>
      new Observable((observer) =>
        bus.subscribe((event) => {
          if (event instanceof type) observer.next(event.payload);
        }),
      ),
    eventStreamAsObservable: () => toObservable(bus),
  };
}

/** Compatibility with 1.x, including immediate nested emissions and RxJS error reporting. */
export class EventBusRxJS<Allowed extends AnyBusEvent = AnyBusEvent>
  implements RxEventStreams<Allowed>, Subscribable<Allowed>
{
  private readonly events = new Subject<Allowed>();

  emit(event: Allowed): void {
    this.events.next(event);
  }

  subscribe(
    listener: (event: Allowed) => void,
    { signal }: { signal?: AbortSignal } = {},
  ): Unsubscribe {
    if (signal?.aborted) return () => {};
    const subscription = this.events.subscribe(listener);
    const off = () => subscription.unsubscribe();
    if (signal) {
      signal.addEventListener("abort", off, { once: true });
      subscription.add(() => signal.removeEventListener("abort", off));
    }
    return off;
  }

  on$<E extends Allowed>(type: EventClass<E>): Observable<E["payload"]> {
    return this.events.pipe(
      filter((event): event is E => event instanceof type),
      map((event) => event.payload),
    );
  }

  /** @deprecated Use eventStreamAsObservable() instead. */
  get eventStream$(): Observable<Allowed> {
    return this.eventStreamAsObservable();
  }

  eventStreamAsObservable(): Observable<Allowed> {
    return this.events.asObservable();
  }

  eventStreamAsAsyncIterable(options?: AsyncIterableOptions): AsyncIterable<Allowed> {
    return toAsyncIterable<Allowed>(this, options);
  }
}

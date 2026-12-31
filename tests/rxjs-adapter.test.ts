import { describe, expect, it, vi } from "vite-plus/test";
import { map, take } from "rxjs";
import { BusEvent, createChannel, EventBus } from "../packages/core/mod.ts";
import { EventBusRxJS, toObservable, withRxJS } from "../packages/rxjs/mod.ts";

class Count extends BusEvent<number> {}
class Reset extends BusEvent<void> {}

describe("RxJS adapters", () => {
  it("subscribes lazily and cleans up each observer on completion or unsubscribe", () => {
    const channel = createChannel<number>();
    const stop = vi.fn();
    const subscribe = vi.fn((listener: (value: number) => void) => {
      const off = channel.subscribe(listener);
      return () => {
        off();
        stop();
      };
    });
    const stream = toObservable({ subscribe });
    expect(subscribe).not.toHaveBeenCalled();
    const first = vi.fn();
    stream.pipe(take(1)).subscribe(first);
    const second = vi.fn();
    const sub = stream.subscribe(second);
    expect(subscribe).toHaveBeenCalledTimes(2);
    channel.emit(0);
    expect(stop).toHaveBeenCalledTimes(1);
    channel.emit(2);
    expect(first).toHaveBeenCalledExactlyOnceWith(0);
    expect(second).toHaveBeenCalledTimes(2);
    sub.unsubscribe();
    sub.unsubscribe();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("registers on$ through native routing and releases the indexed listener", () => {
    const bus = new EventBus({ routing: "adaptive" });
    for (let i = 0; i < 16; i++) bus.on(class extends BusEvent<void> {}, () => {});
    const on = vi.spyOn(bus, "on");
    const counts = withRxJS(bus).on$(Count);
    expect(on).not.toHaveBeenCalled();
    const seen = vi.fn();
    const subscription = counts.subscribe(seen);
    expect(on).toHaveBeenCalledWith(Count, expect.any(Function));
    bus.emit(new Reset());
    bus.emit(new (class extends Count {})(3));
    subscription.unsubscribe();
    expect(seen).toHaveBeenCalledExactlyOnceWith(3);
    expect(bus.listenerCount()).toBe(16);
  });

  it("pipes filtered payloads and preserves full events from the same native bus", () => {
    const bus = new EventBus<Count | Reset>();
    const subscribe = vi.spyOn(bus, "subscribe");
    const rx = withRxJS(bus);
    const counts = rx.on$(Count);
    const events = rx.eventStreamAsObservable();
    expect(subscribe).not.toHaveBeenCalled();
    const value = vi.fn();
    const raw = vi.fn();
    const sub = events.subscribe(raw);
    counts
      .pipe(
        map((n) => n * 2),
        take(1),
      )
      .subscribe(value);
    const reset = new Reset();
    bus.emit(reset);
    bus.emit(new Count(3));
    sub.unsubscribe();
    bus.emit(new Count(4));
    expect(raw.mock.calls[0][0]).toBe(reset);
    expect(raw).toHaveBeenCalledTimes(2);
    expect(value).toHaveBeenCalledExactlyOnceWith(6);
  });

  it("retains FIFO on native buses and immediate nested delivery on the legacy bus", () => {
    const native = new EventBus<Count>();
    const legacy = new EventBusRxJS<Count>();
    for (const [bus, rx, order] of [
      [native, withRxJS(native), [1, 2]],
      [legacy, legacy, [2, 1]],
    ] as const) {
      const received: number[] = [];
      rx.on$(Count).subscribe((n) => {
        if (n === 1) bus.emit(new Count(2));
      });
      rx.on$(Count).subscribe((n) => received.push(n));
      bus.emit(new Count(1));
      expect(received).toEqual(order);
    }
  });
});

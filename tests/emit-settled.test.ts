import { expect, it, vi } from "vite-plus/test";
import { BusEvent, EventBus, defineEvent } from "../packages/core/mod.ts";
import { withRxJS } from "../packages/rxjs/mod.ts";

class Calculate extends BusEvent<number, "calculate", number> {}
class Double extends Calculate {}
class Tick extends defineEvent("tick") {}

it.each(["linear", "adaptive"] as const)(
  "collects matching results in registration order with %s routing",
  async (routing) => {
    const bus = new EventBus({ routing });
    for (let i = 0; i < 16; i++) bus.on(class extends BusEvent<void> {}, () => {});
    const observe = vi.fn();
    const sub = withRxJS(bus).on$(Calculate).subscribe(observe);
    bus.subscribe(() => new Promise<void>(() => {}));
    let release!: (n: number) => void;
    bus.once(
      Calculate,
      () =>
        new Promise<number>((resolve) => {
          release = resolve;
        }),
    );
    bus.on(Double, (n) => {
      release(n);
      return n * 2;
    });
    const pending = bus.emitSettled(new Double(3));
    expect(observe).toHaveBeenCalledWith(3);
    expect(await pending).toEqual([
      { status: "fulfilled", value: 3 },
      { status: "fulfilled", value: 6 },
    ]);
    expect(await bus.emitSettled(new Calculate(1))).toEqual([]);
    sub.unsubscribe();
  },
);

it("drains nested emissions before awaiting handlers and respects snapshot changes", async () => {
  const bus = new EventBus();
  const order: string[] = [];
  bus.once(Tick, async () => {
    order.push("first");
    off();
    bus.on(Tick, () => {
      order.push("late");
    });
    const results = await bus.emitSettled(new Calculate(1));
    order.push("done");
    expect(results).toEqual([{ status: "fulfilled", value: 1 }]);
  });
  const off = bus.on(Tick, () => {
    order.push("removed");
  });
  bus.on(Tick, () => {
    order.push("second");
  });
  bus.on(Calculate, (n) => {
    order.push("child");
    bus.emit(new Tick());
    return n;
  });
  const pending = bus.emitSettled(new Tick());
  expect(order).toEqual(["first", "second", "child", "second", "late"]);
  expect(await pending).toEqual(Array(2).fill({ status: "fulfilled", value: undefined }));
  expect(order.at(-1)).toBe("done");
});

it("isolates throws and rejections, reporting observers globally and handlers on request", async () => {
  const report = vi.fn();
  const bus = new EventBus({ onListenerError: report });
  const event = new Calculate(2);
  const sync = new Error("sync"),
    asyncError = new Error("async"),
    observer = new Error("observer");
  bus.on(Calculate, () => {
    throw sync;
  });
  bus.subscribe(async () => {
    throw observer;
  });
  bus.on(Calculate, async () => {
    throw asyncError;
  });
  bus.on(Calculate, (n) => n);
  const expected = [
    { status: "rejected", reason: sync },
    { status: "rejected", reason: asyncError },
    { status: "fulfilled", value: 2 },
  ];
  expect(await bus.emitSettled(event)).toEqual(expected);
  expect(report).toHaveBeenCalledExactlyOnceWith(observer, event);
  report.mockClear();
  expect(await bus.emitSettled(event, { reportErrorsGlobal: true })).toEqual(expected);
  expect(report.mock.calls).toEqual([
    [sync, event],
    [observer, event],
    [asyncError, event],
  ]);
  report.mockClear();
  bus.emit(event);
  await Promise.resolve();
  expect(report.mock.calls).toEqual([
    [sync, event],
    [observer, event],
    [asyncError, event],
  ]);
});

it("skips aborted and queued dispatches and stops waiting for running work", async () => {
  const bus = new EventBus();
  const controller = new AbortController();
  const { signal } = controller;
  const run = vi.fn(() => new Promise<number>(() => {}));
  bus.on(Calculate, run);
  bus.on(Tick, async () => {
    const queued = bus.emitSettled(new Calculate(2), { signal });
    controller.abort("stop");
    await expect(queued).rejects.toBe("stop");
  });
  const running = bus.emitSettled(new Calculate(1), { signal });
  expect(await bus.emitSettled(new Tick())).toEqual([{ status: "fulfilled", value: undefined }]);
  await expect(running).rejects.toBe("stop");
  await expect(bus.emitSettled(new Calculate(3), { signal })).rejects.toBe("stop");
  expect(run).toHaveBeenCalledExactlyOnceWith(1);
});

import { expect, it, vi } from "vite-plus/test";
import {
  BusEvent,
  EventBus,
  defineEvent,
  type EventClass,
  type AnyBusEvent,
} from "../packages/core/mod.ts";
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
    bus.handleTypedOnce(
      Double,
      () =>
        new Promise<number>((resolve) => {
          release = resolve;
        }),
    );
    bus.handleTyped(Double, (n) => n * 2);
    const pending = bus.emitSettled(new Double(3));
    expect(observe).toHaveBeenCalledWith(3);
    // Finish the first handler only after the second has returned.
    release(3);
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
  bus.handleTypedOnce(Tick, async () => {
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
  bus.handleTyped(Calculate, (n) => {
    order.push("child");
    bus.emit(new Tick());
    return n;
  });
  const pending = bus.emitSettled(new Tick());
  expect(order).toEqual(["first", "second", "child", "second", "late"]);
  expect(await pending).toEqual([{ status: "fulfilled", value: undefined }]);
  expect(order.at(-1)).toBe("done");
});

it("isolates throws and rejections, reporting observers globally and handlers on request", async () => {
  const report = vi.fn();
  const bus = new EventBus({ onListenerError: report });
  const event = new Calculate(2);
  const sync = new Error("sync"),
    asyncError = new Error("async"),
    observer = new Error("observer");
  bus.handleTyped(Calculate, () => {
    throw sync;
  });
  bus.subscribe(async () => {
    throw observer;
  });
  bus.handleTyped(Calculate, async () => {
    throw asyncError;
  });
  bus.handleTyped(Calculate, (n) => n);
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
  bus.handleTyped(Calculate, run);
  bus.handleTyped(Tick, async () => {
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

it.each([true, false])(
  "continues dispatch and observes late rejections after abort (report %s)",
  async (reportErrorsGlobal) => {
    const report = vi.fn();
    const controller = new AbortController();
    const bus = new EventBus({ onListenerError: report });
    const event = new Calculate(1);
    let fail!: (reason: unknown) => void;
    bus.handleTyped(Calculate, () => {
      controller.abort("stop");
      return new Promise<number>((_, reject) => {
        fail = reject;
      });
    });
    const next = vi.fn(() => 2);
    bus.handleTypedOnce(Calculate, next);
    await expect(
      bus.emitSettled(event, { signal: controller.signal, reportErrorsGlobal }),
    ).rejects.toBe("stop");
    expect(next).toHaveBeenCalledOnce();
    fail("late");
    await Promise.resolve();
    expect(report.mock.calls).toEqual(reportErrorsGlobal ? [["late", event]] : []);
  },
);

it("isolates rejected error reporters for emit and emitSettled", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const bus = new EventBus({
      onListenerError: async () => {
        throw new Error("report");
      },
    });
    bus.handleTyped(Tick, () => {
      throw new Error("listener");
    });
    bus.emit(new Tick());
    const results = await bus.emitSettled(new Tick(), { reportErrorsGlobal: true });
    expect(results[0].status).toBe("rejected");
    expect(log).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});

it("keeps generic base observers out of numeric results", async () => {
  const bus = new EventBus();
  bus.on(BusEvent, () => "base");
  bus.once(BusEvent<number, "calculate", string>, () => "specialized");
  const erased: EventClass<AnyBusEvent> = Calculate;
  bus.on(erased, () => "erased");
  bus.handleTyped(Calculate, (n) => n * 2);
  const values = await bus.emitSettled(new Calculate(4));
  expect(values).toEqual([{ status: "fulfilled", value: 8 }]);
});

it.each(["linear", "adaptive"] as const)(
  "keeps exact handlers and inherited observers in one FIFO with %s routing",
  async (routing) => {
    const bus = new EventBus({ routing });
    for (let i = 0; i < 16; i++) bus.on(class extends BusEvent<void> {}, () => {});
    const order: string[] = [];
    bus.on(Calculate, (n) => order.push("observe " + n));
    bus.handleTypedOnce(Calculate, (n) => {
      order.push("once " + n);
      bus.emit(new Calculate(n + 1));
      return n;
    });
    bus.subscribe((event) => order.push("raw " + event.payload));
    bus.handleTyped(Calculate, (n) => {
      order.push("handleTyped " + n);
      return n * 2;
    });
    bus.once(Calculate, () => new Promise<void>(() => {}));
    expect(await bus.emitSettled(new Double(1))).toEqual([]);
    expect(await bus.emitSettled(new Calculate(2))).toEqual([
      { status: "fulfilled", value: 2 },
      { status: "fulfilled", value: 4 },
    ]);
    expect(order).toEqual([
      "observe 1",
      "raw 1",
      "observe 2",
      "once 2",
      "raw 2",
      "handleTyped 2",
      "observe 3",
      "raw 3",
      "handleTyped 3",
    ]);
  },
);

it("consumes handleTypedOnce on plain emit and cleans up aborted and disposed handlers", async () => {
  const bus = new EventBus<Calculate>();
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let count = 0;
  const once = vi.fn((n: number) => {
    count = bus.listenerCount();
    controller.abort();
    return n;
  });
  const skipped = vi.fn(() => 42);
  bus.handleTypedOnce(Calculate, once);
  bus.handleTyped(Calculate, skipped, options);
  bus.handleTypedOnce(Calculate, skipped, options);
  const off = bus.handleTyped(Calculate, skipped);
  off[Symbol.dispose]();
  off();
  bus.emit(new Calculate(1));
  bus.handleTypedOnce(Calculate, skipped, options);
  expect(count).toBe(2);
  expect(bus.listenerCount()).toBe(0);
  expect(await bus.emitSettled(new Calculate(2))).toEqual([]);
  expect(once).toHaveBeenCalledExactlyOnceWith(1);
  expect(skipped).not.toHaveBeenCalled();
});

it("reports on and once failures globally without waiting for observers", async () => {
  const report = vi.fn();
  const bus = new EventBus({ onListenerError: report });
  const event = new Calculate(3);
  bus.on(Calculate, () => {
    throw new Error("sync");
  });
  bus.once(Calculate, async () => {
    throw new Error("async");
  });
  bus.on(Calculate, () => new Promise<void>(() => {}));
  bus.handleTyped(Calculate, (n) => n);
  expect(await bus.emitSettled(event)).toEqual([{ status: "fulfilled", value: 3 }]);
  expect(report.mock.calls).toEqual([
    [new Error("sync"), event],
    [new Error("async"), event],
  ]);
});

it("ignores custom instanceof for handlers and an instance's own constructor property", async () => {
  class Other extends Calculate {
    static [Symbol.hasInstance]() {
      return true;
    }
  }
  const bus = new EventBus();
  const observer = vi.fn();
  bus.on(Other, observer);
  bus.handleTyped(Other, () => 99);
  bus.handleTyped(Calculate, (n) => n);
  const event = new Calculate(2);
  Object.defineProperty(event, "constructor", { value: Other });
  expect(await bus.emitSettled(event)).toEqual([{ status: "fulfilled", value: 2 }]);
  expect(observer).toHaveBeenCalledOnce();
});

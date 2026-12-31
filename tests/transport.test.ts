import { getEventListeners } from "node:events";
import { setImmediate } from "node:timers/promises";
import { describe, it, expect, vi } from "vite-plus/test";
import { defineEvent, EventBus, BusEvent } from "@codemonument/event-bus-core";
import { z } from "zod";
import * as v from "valibot";
import {
  createEventCodec,
  withTransport,
  messagePortTransport,
  broadcastChannelTransport,
  type TransportEndpoint,
  type EventMessage,
} from "../packages/transport/mod.ts";
import { checkEndpointContract } from "../packages/transport/testing.ts";

class Saved extends defineEvent("saved")<string> {}
class Child extends Saved {}
class Closed extends defineEvent("closed") {}
const isString = (value: unknown): value is string => typeof value === "string";
const saved = { event: Saved, validate: isString };
const codec = createEventCodec([saved, { event: Closed, payload: false }]);
const msg = { id: "saved", payload: "ok" };
function pair() {
  const sends: EventMessage[] = [];
  let receive: (message: unknown) => void = () => {};
  const off = vi.fn();
  const endpoint: TransportEndpoint = {
    send(message) {
      sends.push(message);
    },
    subscribe(fn) {
      receive = fn;
      return off;
    },
  };
  return { endpoint, sends, off, deliver: (message: unknown) => receive(message) };
}
describe("event codec", () => {
  it("maps exact classes, including distinct IDs for inherited events", () => {
    expect(() => createEventCodec([saved, { event: Child, validate: isString }])).toThrow(
      "DUPLICATE_EVENT_ID",
    );
    expect(() => createEventCodec([saved, { ...saved, id: "other" }])).toThrow(
      "INVALID_REGISTRATION",
    );
    expect(() => codec.encode(new Child("ok"))).toThrow("UNREGISTERED_EVENT");
    const extended = createEventCodec([saved, { event: Child, id: "child", validate: isString }]);
    const event = extended.decode(structuredClone(extended.encode(new Child("ok"))));
    expect(event).toBeInstanceOf(Child);
    expect(event).toBeInstanceOf(Saved);
    expect(event.id).toBe("saved");
  });
  it("validates before invoking custom constructors", () => {
    class Custom extends BusEvent<string> {
      constructor(
        value: string,
        readonly context: number,
      ) {
        super(value);
      }
    }
    const create = vi.fn((value: string) => new Custom(value, 42));
    const custom = createEventCodec([{ event: Custom, id: "saved", schema: v.string(), create }]);
    for (const input of [
      null,
      {},
      [],
      Object.create(msg),
      { id: "saved" },
      { id: "saved", payload: 0 },
      { id: "other" },
    ])
      expect(() => custom.decode(input)).toThrow();
    expect(create).not.toHaveBeenCalled();
    expect(custom.decode(msg).context).toBe(42);
  });
  it("preserves payload absence across JSON", () => {
    const value = codec.encode(new Closed());
    expect(value).toStrictEqual({ id: "closed" });
    expect(codec.decode(JSON.parse(JSON.stringify(value)))).toBeInstanceOf(Closed);
    expect(() => codec.decode({ ...value, payload: undefined })).toThrow("INVALID_PAYLOAD");
  });
  it("uses transformed output and preserves issue paths", () => {
    class Updated extends defineEvent("updated")<Date> {}
    const dates = createEventCodec([
      {
        event: Updated,
        schema: z.object({ time: z.iso.datetime() }).transform((x) => new Date(x.time)),
        serialize: (date) => ({ time: date.toISOString() }),
      },
    ]);
    const date = new Date();
    expect(
      dates.decode(JSON.parse(JSON.stringify(dates.encode(new Updated(date))))).payload,
    ).toEqual(date);
    expect(() => dates.decode({ id: "updated", payload: { time: false } })).toThrow(
      expect.objectContaining({ issues: [expect.objectContaining({ path: ["time"] })] }),
    );
  });
  it("classifies rejected schemas, construction and serialization errors", async () => {
    const boom = () => {
      throw new Error("failed");
    };
    const broken = createEventCodec([{ ...saved, create: boom, serialize: boom }]);
    expect(() => broken.decode(msg)).toThrow("CONSTRUCTION_FAILED");
    expect(() => broken.encode(new Saved("ok"))).toThrow("SERIALIZATION_FAILED");
    const asyncCodec = createEventCodec([
      {
        event: Saved,
        schema: { "~standard": { version: 1, vendor: "test", validate: async () => boom() } },
      },
    ]);
    expect(() => asyncCodec.decode(msg)).toThrow("ASYNC_VALIDATION_REQUIRED");
    await expect(asyncCodec.decodeAsync(msg)).rejects.toThrow("INVALID_PAYLOAD");
  });
});
describe("transport", () => {
  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid default capacity %s at construction",
    (capacity) => {
      const { signal } = new AbortController();
      expect(() => withTransport(new EventBus(), codec, { capacity, signal })).toThrow(RangeError);
      expect(getEventListeners(signal, "abort")).toHaveLength(0);
    },
  );

  it("receives only from the input link and sends only to the output link", async () => {
    const bus = new EventBus();
    const transport = withTransport(bus, codec);
    const input = pair();
    const output = pair();
    const subscribe = vi.spyOn(output.endpoint, "subscribe");
    transport.connect(input.endpoint, { direction: "receive" });
    transport.connect(output.endpoint, { direction: "send" });
    bus.emit(new Saved("local"));
    const received = new Promise<string>((resolve) => bus.once(Saved, resolve));
    output.deliver({ id: "saved", payload: "unexpected" });
    input.deliver(msg);
    expect(await received).toBe("ok");
    expect(subscribe).not.toHaveBeenCalled();
    expect(input.sends).toEqual([]);
    expect(output.sends).toEqual([{ id: "saved", payload: "local" }, msg]);
    transport.dispose();
  });

  it("isolates echoes per connection and forwards nested local events", async () => {
    const bus = new EventBus();
    const transport = withTransport(bus, codec);
    const a = pair(),
      b = pair();
    bus.on(Saved, (value) => {
      if (value === "ok") bus.emit(new Closed());
    });
    const stop = transport.connect(a.endpoint);
    transport.connect(b.endpoint);
    bus.emit(new Child("skip"));
    a.deliver(msg);
    await vi.waitFor(() => expect(b.sends).toEqual([msg, { id: "closed" }]));
    expect(a.sends).toEqual([{ id: "closed" }]);
    stop();
    stop();
    a.deliver(msg);
    bus.emit(new Closed());
    expect(a.sends).toHaveLength(1);
    expect(a.off).toHaveBeenCalledOnce();
  });
  it("suppresses manual echoes on all subscribers and reports invalid messages", async () => {
    const bus = new EventBus();
    const onError = vi.fn();
    const t = withTransport(bus, codec, { onError });
    const send = vi.fn();
    t.subscribe(send);
    t.subscribe(send);
    await t.receive(msg);
    await t.receive({ id: "unknown" });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "UNKNOWN_EVENT_ID" }));
    expect(send).not.toHaveBeenCalled();
  });
  it("bounds and orders asynchronous work and drops pending receives on abort", async () => {
    const bus = new EventBus();
    const values: string[] = [];
    bus.on(Saved, (value) => values.push(value));
    const onError = vi.fn();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const delayed = createEventCodec([
      {
        event: Saved,
        schema: z.string().transform(async (x) => {
          if (x === "ok") await gate;
          return x;
        }),
      },
    ]);
    const t = withTransport(bus, delayed, { capacity: 2, onError });
    const link = pair(),
      controller = new AbortController();
    t.connect(link.endpoint, { signal: controller.signal, direction: "receive" });
    link.deliver(msg);
    link.deliver(msg);
    const first = t.receive(msg),
      second = t.receive({ ...msg, payload: "second" });
    await t.receive(msg);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "QUEUE_OVERFLOW" }));
    expect(values).toEqual([]);
    controller.abort();
    release();
    await Promise.all([first, second]);
    expect(values).toEqual(["ok", "second"]);
    expect(link.sends).toEqual([]);
    expect(link.off).toHaveBeenCalledOnce();
  });
  it("continues after send failure and rejects the newest send on overflow", async () => {
    const bus = new EventBus();
    const onError = vi.fn();
    const t = withTransport(bus, codec, { onError, capacity: 2 });
    const endpoint = pair().endpoint;
    const send = vi.fn().mockRejectedValueOnce(new Error("send")).mockResolvedValue(undefined);
    const stop = t.connect({ ...endpoint, send }, { direction: "send" });
    for (let i = 0; i < 3; i++) bus.emit(new Saved(String(i)));
    expect(send).toHaveBeenCalledTimes(1);
    await vi.waitFor(() =>
      expect(send.mock.calls).toEqual([
        [{ id: "saved", payload: "0" }],
        [{ id: "saved", payload: "1" }],
      ]),
    );
    expect(onError.mock.calls.map(([e]) => e.code)).toEqual(["QUEUE_OVERFLOW", "SEND_FAILED"]);
    stop();
  });
  it("cancels queued sends when disconnected during an active send", async () => {
    const bus = new EventBus();
    let release!: () => void;
    const active = new Promise<void>((resolve) => {
      release = resolve;
    });
    const send = vi.fn(() => active);
    const stop = withTransport(bus, codec).connect({ ...pair().endpoint, send });
    bus.emit(new Saved("active"));
    bus.emit(new Saved("queued"));
    expect(send).toHaveBeenCalledExactlyOnceWith({ id: "saved", payload: "active" });
    stop();
    release();
    // Let all promise reactions from the active send drain before checking for another send.
    await setImmediate();
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("rolls back setup failures and skips aborted links", () => {
    const bus = new EventBus(),
      t = withTransport(bus, codec);
    const endpoint = {
      send: vi.fn(),
      subscribe() {
        throw new Error("setup");
      },
    };
    expect(() => t.connect(endpoint)).toThrow("setup");
    t.connect(endpoint, { signal: AbortSignal.abort() })();
    bus.emit(new Closed());
    expect(endpoint.send).not.toHaveBeenCalled();
  });
  it("checks port and broadcast endpoints in both directions", async () => {
    const { port1, port2 } = new MessageChannel();
    const name = crypto.randomUUID();
    const a = new BroadcastChannel(name),
      b = new BroadcastChannel(name);
    try {
      await checkEndpointContract(messagePortTransport(port1), messagePortTransport(port2));
      await checkEndpointContract(broadcastChannelTransport(a), broadcastChannelTransport(b));
    } finally {
      port1.close();
      port2.close();
      a.close();
      b.close();
    }
  });
});

it("reports synchronous send and receive errors without dropping subsequent sends", () => {
  const bus = new EventBus<Saved>();
  const errors: string[] = [];
  const transport = withTransport(bus, createEventCodec([saved]), {
    capacity: 1,
    onError: (error) => errors.push(error.code),
  });
  const sent: string[] = [];
  const stop = transport.connect({
    send(message) {
      if (message.payload === "bad") throw new Error("offline");
      sent.push(String(message.payload));
    },
    subscribe(_, options) {
      options?.onError?.(new Error("bad frame"));
      return () => {};
    },
  });
  bus.emit(new Saved("bad"));
  bus.emit(new Saved("a"));
  bus.emit(new Saved("b"));
  stop();
  expect(errors).toEqual(["RECEIVE_FAILED", "SEND_FAILED"]);
  expect(sent).toEqual(["a", "b"]);
});

it("does not echo receives started inside a Core listener", async () => {
  const bus = new EventBus<Saved | Closed>();
  const transport = withTransport(bus, codec);
  const sent: EventMessage[] = [];
  const seen: string[] = [];
  const stop = transport.subscribe((message) => {
    sent.push(message);
  });
  let received: Promise<void> | undefined;
  bus.on(Closed, () => {
    received = transport.receive(msg);
  });
  bus.on(Saved, (value) => seen.push(value));
  bus.emit(new Closed());
  await received;
  expect(sent).toEqual([{ id: "closed" }]);
  expect(seen).toEqual(["ok"]);
  stop();
});

it("detects broken endpoint cancellation", async () => {
  const { port1, port2 } = new MessageChannel();
  const left = messagePortTransport(port1),
    right = messagePortTransport(port2);
  try {
    await expect(
      checkEndpointContract(left, { ...right, subscribe: (fn) => right.subscribe(fn) }),
    ).rejects.toThrow("abort");
  } finally {
    port1.close();
    port2.close();
  }
});

describe("codec results", () => {
  it("round trips registered classes with detached methods", async () => {
    const { tryEncode, tryDecode, tryDecodeAsync } = codec;
    expect(tryEncode(new Saved("ok"))).toStrictEqual({ ok: true, value: msg });
    expect(tryEncode(new Closed())).toStrictEqual({ ok: true, value: { id: "closed" } });
    expect(tryDecode(msg)).toStrictEqual({ ok: true, value: new Saved("ok") });
    expect(await tryDecodeAsync({ id: "closed" })).toStrictEqual({ ok: true, value: new Closed() });
  });

  it("preserves error codes, causes and validation details", () => {
    const cause = new Error("failed");
    const broken = createEventCodec([
      {
        event: Saved,
        schema: z.string(),
        serialize() {
          throw cause;
        },
      },
    ]);
    expect(broken.tryEncode(new Saved("ok"))).toMatchObject({
      ok: false,
      error: { code: "SERIALIZATION_FAILED", eventId: "saved", cause },
    });
    expect(codec.tryEncode(new Child("ok"))).toMatchObject({
      ok: false,
      error: { code: "UNREGISTERED_EVENT" },
    });
    expect(broken.tryDecode({ ...msg, payload: 1 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_PAYLOAD", eventId: "saved", issues: [{ path: [] }] },
    });
    const invalid = {
      get id() {
        throw cause;
      },
    };
    expect(codec.tryDecode(invalid)).toMatchObject({
      ok: false,
      error: { code: "INVALID_MESSAGE", cause },
    });
  });

  it("handles async validation, rejections and synchronous failures", async () => {
    const cause = new Error("schema failure");
    const asyncCodec = createEventCodec([
      {
        event: Saved,
        schema: {
          "~standard": {
            version: 1,
            vendor: "test",
            validate: async (value) => {
              if (value !== "ok") throw cause;
              return { value: "transformed" };
            },
          },
        },
      },
    ]);
    expect(asyncCodec.tryDecode(msg)).toMatchObject({
      ok: false,
      error: { code: "ASYNC_VALIDATION_REQUIRED" },
    });
    await expect(asyncCodec.tryDecodeAsync(msg)).resolves.toStrictEqual({
      ok: true,
      value: new Saved("transformed"),
    });
    await expect(asyncCodec.tryDecodeAsync({ ...msg, payload: false })).resolves.toMatchObject({
      ok: false,
      error: { code: "INVALID_PAYLOAD", cause },
    });
    await expect(asyncCodec.tryDecodeAsync({ id: "unknown" })).resolves.toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_EVENT_ID" },
    });
  });
});

it("releases the shared signal after connection-only use", () => {
  const { signal } = new AbortController();
  for (let i = 0; i < 20; i++) {
    const t = withTransport(new EventBus(), codec, { signal });
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
    t.connect(pair().endpoint)();
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
  }
});

it("disposes all connections, manual subscriptions and queued receives permanently", async () => {
  const { signal } = new AbortController();
  const bus = new EventBus();
  const observe = vi.fn();
  bus.on(Saved, observe);
  const t = withTransport(bus, codec, { signal });
  const a = pair(),
    b = pair();
  const disconnect = t.connect(a.endpoint);
  t.connect(b.endpoint);
  const off = t.subscribe(vi.fn());
  const pending = [t.receive(msg), t.receive(msg)];
  a.deliver(msg);
  t.dispose();
  t.dispose();
  disconnect();
  off();
  t.connect(a.endpoint);
  t.subscribe(vi.fn());
  await Promise.all([...pending, t.receive(msg)]);
  expect(observe).not.toHaveBeenCalled();
  expect(a.off).toHaveBeenCalledOnce();
  expect(b.off).toHaveBeenCalledOnce();
  expect(bus.listenerCount()).toBe(1);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});

it("isolates rejected transport reporters and continues receiving", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const bus = new EventBus();
    const seen = vi.fn();
    bus.on(Saved, seen);
    const t = withTransport(bus, codec, {
      onError: async () => {
        throw new Error("report");
      },
    });
    await t.receive(null);
    await t.receive(msg);
    expect(seen).toHaveBeenCalledWith("ok");
    expect(log).toHaveBeenCalledOnce();
    t.dispose();
  } finally {
    log.mockRestore();
  }
});

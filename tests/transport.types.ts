import { defineEvent, EventBus } from "@codemonument/event-bus-core";
import {
  createEventCodec,
  withTransport,
  type Result,
  type TransportError,
  type EventMessage,
} from "../packages/transport/mod.ts";
import { nodeIpcTransport, nodeWorkerTransport } from "../packages/transport/node.ts";
import type { ChildProcess } from "node:child_process";
import type { Worker } from "node:worker_threads";
import { expectTypeOf } from "vite-plus/test";
import { z } from "zod";
class Saved extends defineEvent("saved")<string> {}
class Closed extends defineEvent("closed") {}
class Updated extends defineEvent("updated")<Date> {}
const codec = createEventCodec([
  { event: Saved, schema: z.string() },
  { event: Closed, payload: false },
  {
    event: Updated,
    schema: z.string().transform((s) => new Date(s)),
    serialize: (d) => d.toISOString(),
  },
]);
expectTypeOf(codec.decode({})).toEqualTypeOf<Saved | Closed | Updated>();
// @ts-expect-error Wrong schema output
createEventCodec([{ event: Saved, schema: z.number() }]);
// @ts-expect-error Missing validator
createEventCodec([{ event: Saved, payload: false }]);
// @ts-expect-error Incompatible incoming events
withTransport(new EventBus<Saved>(), codec);
declare const child: ChildProcess;
declare const worker: Worker;
nodeIpcTransport(child);
nodeIpcTransport(process);
nodeWorkerTransport(worker);

class Contextual extends defineEvent("contextual")<string> {
  constructor(
    value: string,
    readonly context: number,
  ) {
    super(value);
  }
}
// @ts-expect-error A constructor requiring extra arguments needs a factory
createEventCodec([{ event: Contextual, schema: z.string() }]);
createEventCodec([
  {
    event: Contextual,
    schema: z.string(),
    create: (value) => {
      expectTypeOf(value).toEqualTypeOf<string>();
      return new Contextual(value, 1);
    },
  },
]);
createEventCodec([
  // @ts-expect-error Validation modes are exclusive
  {
    event: Saved,
    schema: z.string(),
    validate: (value): value is string => typeof value === "string",
  },
]);
createEventCodec([
  // @ts-expect-error A guard must narrow to the event payload
  { event: Saved, validate: (value): value is number => typeof value === "number" },
]);

const result = codec.tryDecode({});
expectTypeOf(result).toEqualTypeOf<Result<Saved | Closed | Updated, TransportError>>();
expectTypeOf(codec.tryDecodeAsync({})).toEqualTypeOf<Promise<typeof result>>();
expectTypeOf(codec.tryEncode(new Closed())).toEqualTypeOf<Result<EventMessage, TransportError>>();
if (result.ok) {
  expectTypeOf(result.value).toEqualTypeOf<Saved | Closed | Updated>();
  // @ts-expect-error Successful results have no error
  expectTypeOf(result.error);
} else {
  expectTypeOf(result.error).toEqualTypeOf<TransportError>();
  // @ts-expect-error Failed results have no value
  expectTypeOf(result.value);
}

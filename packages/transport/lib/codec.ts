import type { AnyBusEvent, NewableBusEvent } from "@codemonument/event-bus-core";
import type { StandardSchemaV1 } from "@standard-schema/spec";

export type TransportErrorCode =
  | "INVALID_MESSAGE"
  | "UNKNOWN_EVENT_ID"
  | "DUPLICATE_EVENT_ID"
  | "INVALID_REGISTRATION"
  | "INVALID_PAYLOAD"
  | "UNREGISTERED_EVENT"
  | "SERIALIZATION_FAILED"
  | "CONSTRUCTION_FAILED"
  | "ASYNC_VALIDATION_REQUIRED"
  | "SEND_FAILED"
  | "QUEUE_OVERFLOW"
  | "RECEIVE_FAILED";

export class TransportError extends Error {
  constructor(
    public readonly code: TransportErrorCode,
    public readonly eventId?: string,
    cause?: unknown,
    public readonly issues?: readonly StandardSchemaV1.Issue[],
  ) {
    super(eventId ? `${code} (${eventId})` : code, { cause });
    this.name = "TransportError";
  }
}

export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

function ok<T>(value: T) {
  return { ok: true, value } as const;
}

function err(cause: unknown, fallback: "INVALID_MESSAGE" | "SERIALIZATION_FAILED") {
  const error =
    cause instanceof TransportError ? cause : new TransportError(fallback, undefined, cause);
  return { ok: false, error } as const;
}

export interface EventMessage {
  id: string;
  payload?: unknown;
}
export interface EventCodec<E extends AnyBusEvent> {
  accepts(event: AnyBusEvent): event is E;
  encode(event: E): EventMessage;
  decode(message: unknown): E;
  decodeAsync(message: unknown): Promise<E>;
  tryEncode(this: void, event: E): Result<EventMessage, TransportError>;
  tryDecode(this: void, message: unknown): Result<E, TransportError>;
  tryDecodeAsync(this: void, message: unknown): Promise<Result<E, TransportError>>;
}

type TransportEventClass = (new (...args: never[]) => AnyBusEvent) & { readonly id?: string };
type Payload<C extends TransportEventClass> = InstanceType<C>["payload"];
type Validation<P> =
  | { schema: StandardSchemaV1<unknown, P>; validate?: never; payload?: never }
  | { validate: (value: unknown) => value is P; schema?: never; payload?: never }
  | ([P] extends [void]
      ? { payload: false; schema?: never; validate?: never; serialize?: never }
      : never);

export type Registration<C extends TransportEventClass> = {
  event: C;
  serialize?: (payload: Payload<C>) => unknown;
} & (C extends { readonly id: string } ? { id?: string } : { id: string }) &
  Validation<Payload<C>> &
  (C extends NewableBusEvent<InstanceType<C>>
    ? { create?: (payload: Payload<C>) => InstanceType<C> }
    : { create: (payload: Payload<C>) => InstanceType<C> });

// Types are checked per tuple slot. Keep the paired functions together when erasing the key.
interface Entry<E> {
  event: new (...args: never[]) => E;
  id: string;
  payload?: false;
  schema?: StandardSchemaV1;
  validate?: (value: unknown) => boolean;
  serialize?: (value: never) => unknown;
  create?: (value: never) => E;
}

export function createEventCodec<
  const Classes extends readonly TransportEventClass[],
>(registrations: {
  [K in keyof Classes]: { event: Classes[K] } & Registration<NoInfer<Classes[K]>>;
}): EventCodec<InstanceType<Classes[number]>> {
  type E = InstanceType<Classes[number]>;
  const byId = new Map<string, Entry<E>>();
  const byPrototype = new Map<object, Entry<E>>();
  for (const registration of registrations) {
    const id = registration.id ?? registration.event.id;
    const prototype = registration.event.prototype;
    if (
      typeof id !== "string" ||
      !id.trim() ||
      [registration.payload === false, !!registration.schema, !!registration.validate].filter(
        Boolean,
      ).length !== 1
    )
      throw new TransportError("INVALID_REGISTRATION", id);
    if (byId.has(id)) throw new TransportError("DUPLICATE_EVENT_ID", id);
    if (byPrototype.has(prototype)) throw new TransportError("INVALID_REGISTRATION", id);
    const entry = { ...registration, id } as unknown as Entry<E>;
    byId.set(id, entry);
    byPrototype.set(prototype, entry);
  }

  function construct(entry: Entry<E>, value: unknown): E {
    try {
      const event = entry.create
        ? entry.create(value as never)
        : entry.payload === false
          ? new entry.event()
          : new entry.event(value as never);
      if (Object.getPrototypeOf(event) !== entry.event.prototype)
        throw new TypeError("Unexpected event prototype");
      return event;
    } catch (cause) {
      throw new TransportError("CONSTRUCTION_FAILED", entry.id, cause);
    }
  }

  function validate(message: unknown, sync: boolean): E | Promise<E> {
    if (
      !message ||
      typeof message !== "object" ||
      Array.isArray(message) ||
      !Object.hasOwn(message, "id") ||
      !("id" in message) ||
      typeof message.id !== "string" ||
      !message.id
    )
      throw new TransportError("INVALID_MESSAGE");
    const entry = byId.get(message.id);
    if (!entry) throw new TransportError("UNKNOWN_EVENT_ID", message.id);
    const present = Object.hasOwn(message, "payload");
    if (entry.payload === false) {
      if (present) throw new TransportError("INVALID_PAYLOAD", entry.id);
      return construct(entry, undefined);
    }
    if (!present || !("payload" in message)) throw new TransportError("INVALID_PAYLOAD", entry.id);
    const value = message.payload;
    const invalid = (cause: unknown): never => {
      throw new TransportError("INVALID_PAYLOAD", entry.id, cause);
    };
    if (entry.schema) {
      const finish = (result: StandardSchemaV1.Result<unknown>) => {
        if (result.issues)
          throw new TransportError("INVALID_PAYLOAD", entry.id, undefined, result.issues);
        return construct(entry, result.value);
      };
      let result;
      try {
        result = entry.schema["~standard"].validate(value);
      } catch (error) {
        return invalid(error);
      }
      if ("then" in result) {
        if (sync) {
          void result.catch(() => {});
          throw new TransportError("ASYNC_VALIDATION_REQUIRED", entry.id);
        }
        return result.then(finish, invalid);
      }
      return finish(result);
    }
    let valid;
    try {
      valid = entry.validate?.(value);
    } catch (error) {
      return invalid(error);
    }
    if (valid !== true) throw new TransportError("INVALID_PAYLOAD", entry.id);
    return construct(entry, value);
  }

  function encode(event: E): EventMessage {
    const entry = byPrototype.get(Object.getPrototypeOf(event));
    if (!entry) throw new TransportError("UNREGISTERED_EVENT");
    const { id } = entry;
    if (entry.payload === false) return { id };
    try {
      return {
        id,
        payload: entry.serialize ? entry.serialize(event.payload as never) : event.payload,
      };
    } catch (error) {
      throw new TransportError("SERIALIZATION_FAILED", id, error);
    }
  }

  function decode(message: unknown): E {
    return validate(message, true) as E;
  }

  async function decodeAsync(message: unknown): Promise<E> {
    return validate(message, false);
  }

  return {
    accepts(event): event is E {
      return byPrototype.has(Object.getPrototypeOf(event));
    },
    encode,
    decode,
    decodeAsync,
    tryEncode(event) {
      try {
        return ok(encode(event));
      } catch (cause) {
        return err(cause, "SERIALIZATION_FAILED");
      }
    },
    tryDecode(message) {
      try {
        return ok(decode(message));
      } catch (cause) {
        return err(cause, "INVALID_MESSAGE");
      }
    },
    async tryDecodeAsync(message) {
      try {
        return ok(await decodeAsync(message));
      } catch (cause) {
        return err(cause, "INVALID_MESSAGE");
      }
    },
  };
}

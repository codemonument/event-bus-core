import { BusEvent, type EventualPayload } from "./bus-event.base.ts";

/**
 * Create a base class with a stable ID on both the constructor and its instances.
 * Use a distinct string literal for each event. Local dispatch still uses instanceof.
 *
 * @example
 * class Saved extends defineEvent("draft.saved")<string> {}
 */
export function defineEvent<ID extends string>(
  id: string extends ID ? never : ID,
): {
  readonly id: ID;
  new <Payload = void, Result = void>(
    payload: EventualPayload<Payload>,
  ): BusEvent<Payload, ID, Result> & {
    readonly id: ID;
  };
} {
  return class<Payload = void, Result = void> extends BusEvent<Payload, ID, Result> {
    static readonly id = id;
    readonly id = id;
  };
}

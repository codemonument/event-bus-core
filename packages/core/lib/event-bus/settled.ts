export type SettledResult<T> =
  | { status: "fulfilled"; value: T }
  | { status: "rejected"; reason: unknown };

export interface EmitSettledOptions {
  /** Stop waiting. Already started handlers keep running. */
  signal?: AbortSignal;
  /** Also forward handler failures to onListenerError. */
  reportErrorsGlobal?: boolean;
}

/** One per emission. Only matching handlers call run. */
export interface Collector {
  run(invoke: () => unknown): void;
  finish(): void;
  readonly signal?: AbortSignal;
}

type Results = SettledResult<unknown>[];

// Pending handlers retain only this slot after cancellation. In particular,
// keep the event-bound reporter only when late failures must be reported.
interface Slot {
  complete?: (index: number, result: Results[number]) => void;
  report?: (reason: unknown) => void;
}

function watch(slot: Slot, index: number, work: Promise<unknown>) {
  void work.then(
    (value) => slot.complete?.(index, { status: "fulfilled", value }),
    (reason) => {
      slot.report?.(reason);
      slot.complete?.(index, { status: "rejected", reason });
    },
  );
}

export function collect(
  enqueue: (collector: Collector) => void,
  report: (error: unknown) => void,
  { signal, reportErrorsGlobal }: EmitSettledOptions = {},
): Promise<Results> {
  const slot: Slot = reportErrorsGlobal ? { report } : {};
  return new Promise((resolve, reject) => {
    const results: Results = [];
    let count = 0;
    let pending = 0;
    function abort() {
      delete slot.complete;
      results.length = 0;
      reject(signal?.reason);
    }
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    function settle() {
      signal?.removeEventListener("abort", abort);
      delete slot.complete;
      resolve(results);
    }
    slot.complete = (index, result) => {
      results[index] = result;
      if (--pending === 0) settle();
    };
    enqueue({
      signal,
      run(invoke) {
        const index = count++;
        try {
          const work = Promise.resolve(invoke());
          watch(slot, index, work);
          pending++;
        } catch (reason) {
          slot.report?.(reason);
          if (slot.complete) results[index] = { status: "rejected", reason };
        }
      },
      finish() {
        if (!pending) queueMicrotask(settle);
      },
    });
  });
}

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

export function collect(
  enqueue: (collector: Collector) => void,
  report: (error: unknown) => void,
  { signal, reportErrorsGlobal }: EmitSettledOptions = {},
): Promise<SettledResult<unknown>[]> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal?.reason);
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    const results: Promise<SettledResult<unknown>>[] = [];
    function rejected(reason: unknown): SettledResult<never> {
      if (reportErrorsGlobal) report(reason);
      return { status: "rejected", reason };
    }
    enqueue({
      signal,
      run(invoke) {
        try {
          results.push(
            Promise.resolve(invoke()).then(
              (value) => ({ status: "fulfilled" as const, value }),
              rejected,
            ),
          );
        } catch (error) {
          results.push(Promise.resolve(rejected(error)));
        }
      },
      finish() {
        void Promise.all(results).then((values) => {
          signal?.removeEventListener("abort", abort);
          resolve(values);
        });
      },
    });
  });
}

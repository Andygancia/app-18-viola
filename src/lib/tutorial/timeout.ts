/** How long a tutorial network call may take before it counts as failed. */
export const CALL_TIMEOUT_MS = 12_000;

/** Thrown by `withTimeout` when the call did not settle in time. */
export class CallTimeoutError extends Error {
  constructor() {
    super("call timed out");
    this.name = "CallTimeoutError";
  }
}

/**
 * Races `work` against a timer. On a stalled connection the promise would never settle; this turns
 * that into a rejection so the caller can show its error state. The call is not cancelled: a late
 * completion is harmless because every tutorial call is idempotent.
 */
export function withTimeout<T>(work: Promise<T>, ms: number = CALL_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CallTimeoutError()), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

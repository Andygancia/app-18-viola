export type LockState = "open" | "locked" | "blocked";

const MAX_FAILURES = 5;

/** Reads the row returned by register_login_attempt (the attempt being made is already counted). */
export function lockState(
  row: { failures: number; locked_until: string | null } | null,
  now: number,
): LockState {
  if (!row) return "open";
  if (row.locked_until === "infinity") return "blocked";
  if (row.failures > MAX_FAILURES) return "locked";
  if (row.locked_until && new Date(row.locked_until).getTime() > now) return "locked";
  return "open";
}

/**
 * Reads a raw login_attempts row (no attempt being made): the counter is only reset on the
 * next attempt, so a finite lock that already ended counts as open.
 */
export function rawLockState(
  row: { failures: number; locked_until: string | null } | null,
  now: number,
): LockState {
  if (!row) return "open";
  if (row.locked_until === "infinity") return "blocked";
  if (row.locked_until) return new Date(row.locked_until).getTime() > now ? "locked" : "open";
  return row.failures > MAX_FAILURES ? "locked" : "open";
}

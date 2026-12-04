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

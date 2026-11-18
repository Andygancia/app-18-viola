/**
 * Helpers for the leaderboard reveal, which uncovers positions from last place to first.
 * `position` is 1-based (1 = winner); `revealed` counts how many places are uncovered so far.
 */

/** True once `position` has been uncovered (revealing goes from the last place upwards). */
export function isRevealed(position: number, revealed: number, count: number): boolean {
  return position > count - revealed;
}

/** Moves the reveal one step forward (1) or back (-1), clamped to `[0, count]`. */
export function stepRevealed(revealed: number, count: number, dir: 1 | -1): number {
  return Math.min(count, Math.max(0, revealed + dir));
}

/** Milliseconds to wait before revealing `position`: longer suspense towards the top. */
export function revealDelayMs(position: number): number {
  if (position >= 6) return 600;
  if (position === 5) return 1200;
  if (position === 4) return 1500;
  if (position === 1) return 2500;
  return 2000; // positions 3 and 2
}

/** Splits the rows into two columns: the left one takes `ceil(n / 2)`, the right one the rest. */
export function splitColumns<T>(rest: T[]): [T[], T[]] {
  const leftSize = Math.ceil(rest.length / 2);
  return [rest.slice(0, leftSize), rest.slice(leftSize)];
}

/** Keeps showing the `frozen` rows until every one of them has been revealed, then the `latest`. */
export function frozenRows<T>(frozen: T[], latest: T[], revealed: number): T[] {
  return revealed < frozen.length ? frozen : latest;
}

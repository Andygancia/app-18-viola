export type BonusItem = { id: number; points: number };

/** "+15 punti" -> 15; anything else -> null. */
export function parseBonusPoints(body: string): number | null {
  const m = /^\+(\d+) punti$/.exec(body.trim());
  return m ? Number(m[1]) : null;
}

/** Appends `item` unless its id is already queued or was already shown (`seen`). */
export function enqueueBonus<T extends { id: number }>(queue: T[], item: T, seen: Set<number>): T[] {
  if (seen.has(item.id) || queue.some((q) => q.id === item.id)) return queue;
  return [...queue, item];
}

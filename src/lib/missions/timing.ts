import type { MissionStatus } from "./status";

type Timed = { status: MissionStatus; expiresAt: string | null; releasedAt: string | null };

/** Expired and without a valid (pending/approved) submission: can no longer be done. */
export function isMissed(m: Timed, nowMs: number): boolean {
  if (!m.expiresAt) return false;
  if (m.status === "pending" || m.status === "voting" || m.status === "approved") return false;
  return Date.parse(m.expiresAt) <= nowMs;
}

/** Open missions with a deadline first (soonest first), then the rest in original order. */
export function sortByUrgency<T extends Timed>(cards: T[], nowMs: number): T[] {
  const urgent = (m: T) =>
    !!m.expiresAt && !isMissed(m, nowMs) && (m.status === "todo" || m.status === "rejected");
  const first = cards
    .filter(urgent)
    .sort((a, b) => Date.parse(a.expiresAt!) - Date.parse(b.expiresAt!));
  return [...first, ...cards.filter((m) => !urgent(m))];
}

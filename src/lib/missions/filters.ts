import { activeMissions } from "./active";
import type { MissionCard } from "./load";

export type MissionFilter = "attive" | "revisione" | "archivio";

export function parseFilter(v: string | undefined): MissionFilter {
  return v === "revisione" || v === "archivio" ? v : "attive";
}

const releasedMs = (m: MissionCard) => (m.releasedAt ? Date.parse(m.releasedAt) : null);

/** Newest first by releasedAt; missions without it fall back to the assignment id. */
function newestFirst(a: MissionCard, b: MissionCard): number {
  const ra = releasedMs(a);
  const rb = releasedMs(b);
  if (ra !== null && rb !== null && ra !== rb) return rb - ra;
  if (ra !== null && rb === null) return -1;
  if (ra === null && rb !== null) return 1;
  return b.assignmentId - a.assignmentId;
}

/**
 * Missions of one filter. When the evening is `closed` nothing can be sent any more, so
 * ATTIVE is empty and everything not in review is archived (same rule as `missionView`).
 */
export function filterMissions(
  cards: MissionCard[],
  f: MissionFilter,
  nowMs: number,
  closed: boolean,
): MissionCard[] {
  const active = closed ? [] : activeMissions(cards, nowMs);
  if (f === "attive") return active;
  if (f === "revisione") return cards.filter((m) => m.status === "pending" || m.status === "voting");
  const activeIds = new Set(active.map((m) => m.assignmentId));
  return cards
    .filter((m) => m.status !== "pending" && m.status !== "voting" && !activeIds.has(m.assignmentId))
    .sort(newestFirst);
}

export function filterCounts(cards: MissionCard[], nowMs: number, closed: boolean): Record<MissionFilter, number> {
  return {
    attive: filterMissions(cards, "attive", nowMs, closed).length,
    revisione: filterMissions(cards, "revisione", nowMs, closed).length,
    archivio: filterMissions(cards, "archivio", nowMs, closed).length,
  };
}

/** "#007" */
export function missionNumber(assignmentId: number): string {
  return `#${String(assignmentId).padStart(3, "0")}`;
}

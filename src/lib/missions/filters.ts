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

export function filterMissions(cards: MissionCard[], f: MissionFilter, nowMs: number): MissionCard[] {
  if (f === "attive") return activeMissions(cards, nowMs);
  if (f === "revisione") return cards.filter((m) => m.status === "pending");
  const activeIds = new Set(activeMissions(cards, nowMs).map((m) => m.assignmentId));
  return cards
    .filter((m) => m.status !== "pending" && !activeIds.has(m.assignmentId))
    .sort(newestFirst);
}

export function filterCounts(cards: MissionCard[], nowMs: number): Record<MissionFilter, number> {
  return {
    attive: filterMissions(cards, "attive", nowMs).length,
    revisione: filterMissions(cards, "revisione", nowMs).length,
    archivio: filterMissions(cards, "archivio", nowMs).length,
  };
}

/** "#007" */
export function missionNumber(assignmentId: number): string {
  return `#${String(assignmentId).padStart(3, "0")}`;
}

import { activeMissions } from "@/lib/missions/active";
import type { MissionCard } from "@/lib/missions/load";
import { createSeenStore } from "@/lib/vv/seen-store";

const store = createSeenStore("vv18-seen-alarms");

/** Assignment ids whose alarm this device has already shown. Never throws. */
export const readSeen = (): Set<number> => store.read();

/** Remembers these alarms as seen, keeping the latest 200 ids. Never throws. */
export const markSeen = (ids: number[]): void => store.mark(ids);

/** Active missions not yet alarmed, most urgent first. */
export function unseenActive(cards: MissionCard[], seen: Set<number>, nowMs: number): MissionCard[] {
  return activeMissions(cards, nowMs).filter((m) => !seen.has(m.assignmentId));
}

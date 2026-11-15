import { activeMissions } from "@/lib/missions/active";
import type { MissionCard } from "@/lib/missions/load";

const KEY = "vv18-seen-alarms";
/** Only the latest ids are kept: a party never has more missions than this per guest. */
const CAP = 200;

function readList(): number[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is number => Number.isInteger(v)) : [];
  } catch {
    // No storage (server, private mode, blocked site data) or a corrupt value.
    return [];
  }
}

/** Assignment ids whose alarm this device has already shown. Never throws. */
export function readSeen(): Set<number> {
  return new Set(readList());
}

/** Remembers these alarms as seen, keeping the latest 200 ids. Never throws. */
export function markSeen(ids: number[]): void {
  const fresh = new Set(ids);
  const list = [...readList().filter((id) => !fresh.has(id)), ...fresh].slice(-CAP);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Without storage the alarm may show again on the next load; nothing breaks.
  }
}

/** Active missions not yet alarmed, most urgent first. */
export function unseenActive(cards: MissionCard[], seen: Set<number>, nowMs: number): MissionCard[] {
  return activeMissions(cards, nowMs).filter((m) => !seen.has(m.assignmentId));
}

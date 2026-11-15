import { activeMissions } from "./active";
import type { MissionCard } from "./load";
import { isMissed } from "./timing";

export type MissionView = "active" | "pending" | "archive";
export type MissionOutcome = "completata" | "scaduta" | "rifiutata" | "non-disponibile";

/**
 * Which detail view a mission gets: active (still doable, same rule as the ATTIVE filter),
 * pending (in review, shared by the team) or archive. A closed evening archives everything.
 */
export function missionView(m: MissionCard, nowMs: number, closed: boolean): MissionView {
  if (m.status === "pending") return "pending";
  if (!closed && activeMissions([m], nowMs).length === 1) return "active";
  return "archive";
}

/** "Esito" of an archived mission. */
export function missionOutcome(m: MissionCard, nowMs: number): MissionOutcome {
  if (m.status === "approved") return "completata";
  if (!m.active && m.status === "todo") return "non-disponibile";
  if (m.status === "rejected") return "rifiutata";
  if (isMissed(m, nowMs)) return "scaduta";
  return "non-disponibile";
}

const hourMinute = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

/** "21:40" in party time (same on server and phone, so no hydration mismatch); "—" when unknown. */
export function formatReleaseTime(iso: string | null): string {
  return iso ? hourMinute.format(new Date(iso)) : "—";
}

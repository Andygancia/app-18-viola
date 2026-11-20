import { activeMissions } from "./active";
import type { MissionCard } from "./load";
import { isMissed } from "./timing";

export type MissionView = "active" | "pending" | "archive";
export type MissionOutcome = "completata" | "scaduta" | "rifiutata" | "non-disponibile" | "duello-vinto" | "duello-perso" | "non-superata";

/**
 * Which detail view a mission gets: active (still doable, same rule as the ATTIVE filter),
 * pending (in review, shared by the team) or archive. A closed evening archives everything.
 */
export function missionView(m: MissionCard, nowMs: number, closed: boolean): MissionView {
  if (m.status === "pending" || m.status === "voting") return "pending";
  if (m.vote && m.status === "rejected") return "archive";
  if (!closed && activeMissions([m], nowMs).length === 1) return "active";
  return "archive";
}

/** "Esito" of an archived mission: the single source for both the detail and the list. */
export function missionOutcome(m: MissionCard, nowMs: number): MissionOutcome {
  if (m.duel?.outcome === "won") return "duello-vinto";
  if (m.duel?.outcome === "lost") return "duello-perso";
  if (m.status === "approved") return "completata";
  if (!m.active && m.status === "todo") return "non-disponibile";
  if (m.status === "rejected") return m.vote ? "non-superata" : "rifiutata";
  if (isMissed(m, nowMs)) return "scaduta";
  return "non-disponibile";
}

/** Detail wording of each outcome; the list shows the same words in capitals. */
export const OUTCOME_TEXT: Record<MissionOutcome, string> = {
  completata: "Completata",
  scaduta: "Scaduta",
  rifiutata: "Rifiutata",
  "non-disponibile": "Non più disponibile",
  "duello-vinto": "Duello vinto",
  "duello-perso": "Duello perso",
  "non-superata": "Non superata",
};

/** Banner text of a mission waiting for a verdict: a live vote, a tie left to the host, or a proof in review. */
export function pendingLabel(m: MissionCard): string {
  if (m.status === "voting") return "VOTAZIONE IN CORSO";
  if (m.vote) return "PAREGGIO · DECIDE L'HOST";
  return m.kind === "group" ? "PROVA DELLA SQUADRA IN REVISIONE" : "PROVA IN REVISIONE";
}

/** Status label of an ARCHIVIO card: "COMPLETATA", "RIFIUTATA", "SCADUTA", "NON PIÙ DISPONIBILE". */
export function archiveLabel(m: MissionCard, nowMs: number): string {
  return OUTCOME_TEXT[missionOutcome(m, nowMs)].toUpperCase();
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

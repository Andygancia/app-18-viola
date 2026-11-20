import type { MissionCard, MissionData } from "./load";
import { isMissed, sortByUrgency } from "./timing";

export type TimerStage = "normal" | "warn" | "danger" | "final" | "expired";

export type MissionCounters = { inCorso: number; fatte: number; inRevisione: number };

export function flattenMissions(data: MissionData): MissionCard[] {
  return [...data.individual, ...data.specific, ...data.group, ...data.duel];
}

/** Active: mission switched on, still to do (or rejected, so retryable), not expired. */
function isActive(m: MissionCard, nowMs: number): boolean {
  if (m.duel?.outcome === "lost") return false;
  if (m.vote && m.status === "rejected") return false; // no resubmission: archived
  return m.active && (m.status === "todo" || m.status === "rejected") && !isMissed(m, nowMs);
}

const released = (m: MissionCard) => (m.releasedAt ? Date.parse(m.releasedAt) : -Infinity);

/** Active missions, most urgent first: timed by soonest expiry, then untimed by newest release. */
export function activeMissions(cards: MissionCard[], nowMs: number): MissionCard[] {
  const sorted = sortByUrgency(
    cards.filter((m) => isActive(m, nowMs)),
    nowMs,
  );
  const timed = sorted.filter((m) => m.expiresAt);
  const untimed = sorted.filter((m) => !m.expiresAt).sort((a, b) => released(b) - released(a));
  return [...timed, ...untimed];
}

export function missionCounters(cards: MissionCard[], nowMs: number): MissionCounters {
  let fatte = 0;
  let inRevisione = 0;
  for (const m of cards) {
    if (m.duel ? m.duel.outcome === "won" : m.status === "approved") fatte++;
    else if (m.status === "pending" || m.status === "voting") inRevisione++;
  }
  return { inCorso: activeMissions(cards, nowMs).length, fatte, inRevisione };
}

export function timerStage(remainingMs: number): TimerStage {
  if (remainingMs <= 0) return "expired";
  if (remainingMs <= 10_000) return "final";
  if (remainingMs <= 30_000) return "danger";
  if (remainingMs <= 60_000) return "warn";
  return "normal";
}

export function kindLabel(kind: MissionCard["kind"], teamName?: string | null): string {
  if (kind === "individual") return "MISSIONE PERSONALE";
  if (kind === "specific") return "MISSIONE SEGRETA";
  if (kind === "duel") return "DUELLO";
  return teamName?.trim() || "SQUADRA";
}

/** Countdown digits: "04:12", or "1:02:05" past an hour. Rounds up, like formatRemaining. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return h >= 1 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "+N altre attive" under the Home card; singular for one. */
export function moreActive(n: number): string {
  return n === 1 ? "+1 altra attiva" : `+${n} altre attive`;
}

/** "+N altre missioni in arrivo" under the alarm; singular for one. */
export function moreArriving(n: number): string {
  return n === 1 ? "+1 altra missione in arrivo" : `+${n} altre missioni in arrivo`;
}

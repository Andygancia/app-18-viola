import type { DashboardData } from "@/lib/host/dashboard";
import type { Phase } from "@/lib/types";

export const PHASE_STEPS: { phase: Phase; label: string }[] = [
  { phase: "arrival", label: "Arrivo" },
  { phase: "missions", label: "Missioni" },
  { phase: "finished", label: "Finita" },
];

export const SHUTTLE_LABEL: Record<DashboardData["shuttle"]["trip"], string> = {
  auto: "Automatico",
  out: "Andata",
  back: "Ritorno",
  none: "Nessuna",
};

const hhmm = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Rome",
});

/** HH:mm in Europe/Rome. */
export function romeHHmm(iso: string): string {
  return hhmm.format(new Date(iso));
}

/** Share of `part` over `total` as a 0–100 integer; 0 when there is no total. */
export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}

/** "tra N min" (or "ora" when due). */
export function untilLabel(minutes: number): string {
  return minutes <= 0 ? "ora" : `tra ${minutes} min`;
}

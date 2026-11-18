import type { MalusReportRow } from "@/lib/malus/manage";
import { formatMalusPoints } from "@/lib/malus/notice";
import { guestLabel } from "@/lib/profile/label";

const DECIDED_LIMIT = 50;

const time = (iso: string | null): number => (iso ? new Date(iso).getTime() : 0);

/** Splits reports into the contests awaiting review and the decided ones. */
export function contestQueues(rows: MalusReportRow[]): { open: MalusReportRow[]; decided: MalusReportRow[] } {
  const open = rows
    .filter((r) => r.status === "contested")
    .sort((a, b) => time(a.contested_at) - time(b.contested_at));
  const decided = rows
    .filter((r) => r.contested_at !== null && (r.status === "annulled" || r.status === "confirmed"))
    .sort((a, b) => time(b.reviewed_at) - time(a.reviewed_at))
    .slice(0, DECIDED_LIMIT);
  return { open, decided };
}

/** One-line outcome of a decided contest, naming who got the penalty. */
export function contestOutcomeText(r: MalusReportRow): string {
  const pts = formatMalusPoints(r.points);
  if (r.status === "annulled") {
    if (r.reporter_name === null) return "Contestazione approvata";
    return `Contestazione approvata · penalità ${pts} a ${guestLabel(r.reporter_name, r.reporter_nickname)}`;
  }
  return `Contestazione respinta · penalità ${pts} a ${guestLabel(r.target_name, r.target_nickname)}`;
}

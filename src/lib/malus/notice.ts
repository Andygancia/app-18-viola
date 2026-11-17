import type { MalusPenaltyReason, MalusStatus } from "@/lib/malus/manage";

/** "-10 punti · Telefono a tavola" -> { points: 10, title }; anything else -> null. */
export function parseMalusNotice(body: string): { points: number; title: string } | null {
  const m = /^-(\d+) punti · (.+)$/.exec(body.trim());
  return m ? { points: Number(m[1]), title: m[2] } : null;
}

const LABELS: Record<MalusStatus, string> = {
  active: "Valido",
  contested: "Contestato",
  confirmed: "Confermato",
  annulled: "Annullato",
};

export function malusStatusLabel(s: MalusStatus): string {
  return LABELS[s];
}

/** 10 -> "−10" (U+2212 minus). */
export function formatMalusPoints(p: number): string {
  return `−${p}`;
}

/** "segnalazione respinta" / "contestazione respinta". */
export function malusPenaltyReasonLabel(reason: MalusPenaltyReason): string {
  return reason === "false_report" ? "segnalazione respinta" : "contestazione respinta";
}

/** "Penalità −10 · segnalazione respinta · Telefono a tavola". */
export function malusPenaltyText(p: { points: number; reason: MalusPenaltyReason; title: string }): string {
  return `Penalità ${formatMalusPoints(p.points)} · ${malusPenaltyReasonLabel(p.reason)} · ${p.title}`;
}

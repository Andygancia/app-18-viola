import type { MalusStatus } from "@/lib/malus/manage";

export type MalusRowData = {
  id: number;
  target: string;
  reporter: string | null;
  title: string;
  points: number;
  note: string | null;
  status: MalusStatus;
  createdAt: string;
  contestedAt: string | null;
  contestNote: string | null;
  /** Penalty this report caused: who pays it and how much (null when none). */
  penaltyTo: string | null;
};

export type BonusHistoryRow = {
  id: number;
  name: string;
  points: number;
  kind: "bonus" | "balance";
  createdAt: string;
};

export type PointsHistoryItem =
  | { kind: "bonus"; key: string; createdAt: string; row: BonusHistoryRow }
  | { kind: "malus"; key: string; createdAt: string; row: MalusRowData };

/** Newest first; ties: malus before bonus, then higher id first. */
export function mergePointsHistory(bonuses: BonusHistoryRow[], malus: MalusRowData[]): PointsHistoryItem[] {
  const items: PointsHistoryItem[] = [
    ...bonuses.map((row): PointsHistoryItem => ({ kind: "bonus", key: `b${row.id}`, createdAt: row.createdAt, row })),
    ...malus.map((row): PointsHistoryItem => ({ kind: "malus", key: `m${row.id}`, createdAt: row.createdAt, row })),
  ];
  return items.sort((a, b) => {
    const dt = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (dt !== 0) return dt;
    if (a.kind !== b.kind) return a.kind === "malus" ? -1 : 1;
    return b.row.id - a.row.id;
  });
}

export type ContestFlag = "pending" | "decided" | null;

export function contestFlag(r: MalusRowData): ContestFlag {
  if (r.status === "contested") return "pending";
  if (r.contestedAt && (r.status === "confirmed" || r.status === "annulled")) return "decided";
  return null;
}

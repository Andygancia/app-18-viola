export type MissionStatus = "todo" | "pending" | "approved" | "rejected";

export const STATUS_LABELS: Record<MissionStatus, string> = {
  todo: "da fare",
  pending: "in revisione",
  approved: "approvata ✓",
  rejected: "rifiutata – riprova",
};

export function deriveMissionStatus(
  submissions: { status: "pending" | "approved" | "rejected"; created_at: string | null }[],
): MissionStatus {
  if (submissions.length === 0) return "todo";
  const latest = submissions.reduce((a, b) =>
    new Date(b.created_at ?? 0).getTime() > new Date(a.created_at ?? 0).getTime() ? b : a,
  );
  return latest.status;
}

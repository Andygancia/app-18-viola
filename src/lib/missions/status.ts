export type MissionStatus = "todo" | "pending" | "approved" | "rejected" | "voting";

export function deriveMissionStatus(
  submissions: { status: "pending" | "approved" | "rejected" | "voting"; created_at: string | null }[],
): MissionStatus {
  if (submissions.length === 0) return "todo";
  const latest = submissions.reduce((a, b) =>
    new Date(b.created_at ?? 0).getTime() > new Date(a.created_at ?? 0).getTime() ? b : a,
  );
  return latest.status;
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { publicName } from "@/lib/leaderboard";
import { deriveMissionStatus, type MissionStatus } from "./status";

export type MissionCard = {
  assignmentId: number;
  title: string;
  description: string | null;
  points: number;
  requiresPhoto: boolean;
  active: boolean;
  kind: "individual" | "specific" | "group";
  status: MissionStatus;
  releasedAt: string | null;
  expiresAt: string | null;
};

export type MissionData = {
  individual: MissionCard[];
  specific: MissionCard[];
  group: MissionCard[];
  teammates: string[];
  /** Name of the guest's own team (groups.name); null before teams exist or when unnamed. */
  teamName: string | null;
};

type Sub = { assignment_id: number; status: "pending" | "approved" | "rejected"; created_at: string | null };

export async function loadMissions(client: SupabaseClient, userId: string): Promise<MissionData> {
  const { data: assignments } = await client
    .from("assignments")
    .select(
      "id, user_id, group_id, released_at, expires_at, missions(kind, title, description, points, requires_photo, active)",
    )
    .order("id");
  const rows = assignments ?? [];
  const ids = rows.map((r) => r.id as number);

  const [subsRes, membersRes] = await Promise.all([
    ids.length
      ? client
          .from("submissions")
          .select("assignment_id, status, created_at")
          .in("assignment_id", ids)
      : Promise.resolve({ data: [] as Sub[] }),
    client.from("group_members").select("user_id, profiles(display_name, nickname), groups(name)"),
  ]);
  const subs = (subsRes.data ?? []) as Sub[];

  const data: MissionData = { individual: [], specific: [], group: [], teammates: [], teamName: null };
  for (const r of rows) {
    const m = (Array.isArray(r.missions) ? r.missions[0] : r.missions) as
      | {
          kind: MissionCard["kind"];
          title: string | null;
          description: string | null;
          points: number;
          requires_photo: boolean;
          active: boolean;
        }
      | null;
    if (!m) continue;
    data[m.kind].push({
      assignmentId: r.id as number,
      title: m.title ?? "",
      description: m.description,
      points: m.points,
      requiresPhoto: m.requires_photo,
      active: m.active,
      kind: m.kind,
      status: deriveMissionStatus(subs.filter((s) => s.assignment_id === r.id)),
      releasedAt: (r.released_at as string | null) ?? null,
      expiresAt: (r.expires_at as string | null) ?? null,
    });
  }
  for (const gm of membersRes.data ?? []) {
    if (gm.user_id === userId) {
      const g = (Array.isArray(gm.groups) ? gm.groups[0] : gm.groups) as { name: string | null } | null;
      data.teamName = g?.name?.trim() || null;
      continue;
    }
    const p = (Array.isArray(gm.profiles) ? gm.profiles[0] : gm.profiles) as
      | { display_name: string; nickname: string | null }
      | null;
    if (p) data.teammates.push(publicName(p));
  }
  return data;
}

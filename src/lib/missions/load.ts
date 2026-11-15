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
  /** Planned duration of the mission (missions.duration_minutes); null when untimed or deadline-only. */
  durationMinutes: number | null;
  /** Photo of the caller's own latest submission (a teammate's photo is not readable). */
  myPhotoPath: string | null;
  /** The mission points once approved, else 0. */
  pointsAwarded: number;
};

export type MissionData = {
  individual: MissionCard[];
  specific: MissionCard[];
  group: MissionCard[];
  teammates: string[];
  /** Name of the guest's own team (groups.name); null before teams exist or when unnamed. */
  teamName: string | null;
};

type Sub = {
  assignment_id: number;
  status: "pending" | "approved" | "rejected";
  created_at: string | null;
  submitted_by: string;
  photo_path: string | null;
};

const createdMs = (s: Sub) => new Date(s.created_at ?? 0).getTime();

/**
 * The guest's own missions: their individual/specific assignments and their team's.
 * Rows are filtered here too, not only by RLS, because a host can read every assignment
 * and every team, and must still see only their own missions.
 */
export async function loadMissions(client: SupabaseClient, userId: string): Promise<MissionData> {
  const [assignmentsRes, membersRes] = await Promise.all([
    client
      .from("assignments")
      .select(
        "id, user_id, group_id, released_at, expires_at, missions(kind, title, description, points, requires_photo, active, duration_minutes)",
      )
      .order("id"),
    client.from("group_members").select("user_id, group_id, profiles(display_name, nickname), groups(name)"),
  ]);
  const members = membersRes.data ?? [];
  const myGroupId = (members.find((gm) => gm.user_id === userId)?.group_id as number | undefined) ?? null;
  const rows = (assignmentsRes.data ?? []).filter(
    (r) => r.user_id === userId || (myGroupId !== null && r.group_id === myGroupId),
  );
  const ids = rows.map((r) => r.id as number);

  const subsRes = ids.length
    ? await client.from("submissions").select("assignment_id, status, created_at, submitted_by, photo_path").in("assignment_id", ids)
    : { data: [] as Sub[] };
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
          duration_minutes: number | null;
        }
      | null;
    if (!m) continue;
    const rowSubs = subs.filter((s) => s.assignment_id === r.id);
    const status = deriveMissionStatus(rowSubs);
    const myLatest = rowSubs
      .filter((s) => s.submitted_by === userId)
      .reduce<Sub | null>((a, b) => (a === null || createdMs(b) > createdMs(a) ? b : a), null);
    data[m.kind].push({
      assignmentId: r.id as number,
      title: m.title ?? "",
      description: m.description,
      points: m.points,
      requiresPhoto: m.requires_photo,
      active: m.active,
      kind: m.kind,
      status,
      releasedAt: (r.released_at as string | null) ?? null,
      expiresAt: (r.expires_at as string | null) ?? null,
      durationMinutes: m.duration_minutes ?? null,
      myPhotoPath: myLatest?.photo_path ?? null,
      pointsAwarded: status === "approved" ? m.points : 0,
    });
  }
  for (const gm of members) {
    if (myGroupId === null || gm.group_id !== myGroupId) continue;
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

/**
 * One of the guest's missions by assignment id, with their team; null when it is not theirs
 * or their team's (the same filtering as loadMissions, so a host gets null for others' missions).
 */
export async function loadMission(
  client: SupabaseClient,
  userId: string,
  assignmentId: number,
): Promise<{ card: MissionCard; teamName: string | null; teammates: string[] } | null> {
  return findMission(await loadMissions(client, userId), assignmentId);
}

/** One mission of already loaded MissionData by assignment id, with the team; null when absent. */
export function findMission(
  data: MissionData,
  assignmentId: number,
): { card: MissionCard; teamName: string | null; teammates: string[] } | null {
  const card = [...data.individual, ...data.specific, ...data.group].find((m) => m.assignmentId === assignmentId);
  if (!card) return null;
  return { card, teamName: data.teamName, teammates: data.teammates };
}

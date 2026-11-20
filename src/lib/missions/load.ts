import type { SupabaseClient } from "@supabase/supabase-js";
import { publicName } from "@/lib/leaderboard";
import { resolveMissionCommands, teamLabel } from "./commands";
import { deriveMissionStatus, type MissionStatus } from "./status";

export type MissionCard = {
  assignmentId: number;
  title: string;
  description: string | null;
  points: number;
  requiresPhoto: boolean;
  requiresText: boolean;
  /** 1 (easy) to 3 (hard). */
  difficulty: number;
  active: boolean;
  /** True when the mission is decided by the other guests voting (/votazione). */
  vote: boolean;
  kind: "individual" | "specific" | "group" | "duel";
  status: MissionStatus;
  releasedAt: string | null;
  expiresAt: string | null;
  /** Planned duration of the mission (missions.duration_minutes); null when untimed or deadline-only. */
  durationMinutes: number | null;
  /** Photo of the caller's own latest submission (a teammate's photo is not readable). */
  myPhotoPath: string | null;
  /** The mission points once approved, else 0. */
  pointsAwarded: number;
  /** Opponent name and result of a duel (from duel_status); null on every other card. */
  duel: { opponent: string; outcome: "won" | "lost" | "open" } | null;
};

export type MissionData = {
  individual: MissionCard[];
  specific: MissionCard[];
  group: MissionCard[];
  duel: MissionCard[];
  teammates: string[];
  /** Name of the guest's own team (groups.name); null before teams exist or when unnamed. */
  teamName: string | null;
};

type DuelOutcome = "won" | "lost" | "open";
type DuelStatusRow = { assignment_id: number; opponent_name: string | null; outcome: DuelOutcome };

type Sub = {
  assignment_id: number;
  status: "pending" | "approved" | "rejected" | "voting";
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
        "id, user_id, group_id, duel_id, released_at, expires_at, random_person_id, random_person:profiles!assignments_random_person_id_fkey(display_name, nickname), random_group:groups!assignments_random_group_id_fkey(id, name), missions(kind, title, description, points, requires_photo, requires_text, active, vote, duration_minutes, difficulty)",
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

  const duels = new Map<number, { opponent: string; outcome: DuelOutcome }>();
  if (rows.some((r) => r.duel_id != null)) {
    // duel_status returns every row to the service role (host guest-detail), so map by assignment.
    const { data: dRows, error: dErr } = await client.rpc("duel_status");
    if (dErr) console.error("duel_status failed", dErr);
    for (const d of (dRows ?? []) as DuelStatusRow[]) {
      duels.set(Number(d.assignment_id), { opponent: d.opponent_name ?? "", outcome: d.outcome });
    }
  }

  const data: MissionData = { individual: [], specific: [], group: [], duel: [], teammates: [], teamName: null };
  for (const r of rows) {
    const m = (Array.isArray(r.missions) ? r.missions[0] : r.missions) as
      | {
          kind: MissionCard["kind"];
          title: string | null;
          description: string | null;
          points: number;
          requires_photo: boolean;
          requires_text: boolean;
          difficulty: number;
          active: boolean;
          vote: boolean;
          duration_minutes: number | null;
        }
      | null;
    if (!m) continue;
    const rowSubs = subs.filter((s) => s.assignment_id === r.id);
    const status = deriveMissionStatus(rowSubs);
    const myLatest = rowSubs
      .filter((s) => s.submitted_by === userId)
      .reduce<Sub | null>((a, b) => (a === null || createdMs(b) > createdMs(a) ? b : a), null);
    const duel =
      m.kind === "duel" ? (duels.get(r.id as number) ?? { opponent: "", outcome: "open" as DuelOutcome }) : null;
    const drawn = (Array.isArray(r.random_person) ? r.random_person[0] : r.random_person) as
      | { display_name: string; nickname: string | null }
      | null;
    const drawnGroup = (Array.isArray(r.random_group) ? r.random_group[0] : r.random_group) as
      | { id: number; name: string | null }
      | null;
    const drawnNames = { person: drawn ? publicName(drawn) : null, team: drawnGroup ? teamLabel(drawnGroup) : null };
    data[m.kind].push({
      assignmentId: r.id as number,
      title: resolveMissionCommands(m.title ?? "", drawnNames) ?? "",
      description: resolveMissionCommands(m.description, drawnNames),
      points: m.points,
      requiresPhoto: m.requires_photo,
      requiresText: m.requires_text,
      difficulty: m.difficulty ?? 1,
      active: m.active,
      vote: m.vote ?? false,
      kind: m.kind,
      status,
      releasedAt: (r.released_at as string | null) ?? null,
      expiresAt: (r.expires_at as string | null) ?? null,
      durationMinutes: m.duration_minutes ?? null,
      myPhotoPath: myLatest?.photo_path ?? null,
      pointsAwarded: (duel ? duel.outcome === "won" : status === "approved") ? m.points : 0,
      duel,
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
  const card = [...data.individual, ...data.specific, ...data.group, ...data.duel].find((m) => m.assignmentId === assignmentId);
  if (!card) return null;
  return { card, teamName: data.teamName, teammates: data.teammates };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildGroups,
  pickIndividualMissions,
  pickSmallestGroup,
  type Rng,
} from "./assign";

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

type Counts = { groupId: number; size: number };

async function loadSettings(admin: SupabaseClient) {
  const res = await admin
    .from("event_settings")
    .select("individual_per_player, group_size")
    .eq("id", 1)
    .single();
  if (res.error) throw new Error(res.error.message);
  return res.data as { individual_per_player: number; group_size: number };
}

/** Random pool: active non-wave individual missions, except "only" ones (assigned to their list). */
async function individualPool(admin: SupabaseClient): Promise<number[]> {
  const rows = check<{ id: number }[]>(
    await admin
      .from("missions")
      .select("id")
      .eq("kind", "individual")
      .eq("active", true)
      .is("wave_id", null)
      .neq("audience", "only"),
  );
  return rows.map((r) => r.id);
}

type Audiences = Map<number, { audience: "except" | "only"; userIds: Set<string> }>;

/** Audience lists of the missions whose audience is not "all". */
async function loadAudiences(admin: SupabaseClient): Promise<Audiences> {
  const missions = check<{ id: number; audience: "except" | "only" }[]>(
    await admin.from("missions").select("id, audience").neq("audience", "all"),
  );
  const out: Audiences = new Map(
    missions.map((m) => [m.id, { audience: m.audience, userIds: new Set<string>() }]),
  );
  if (out.size === 0) return out;
  const rows = check<{ mission_id: number; user_id: string }[]>(
    await admin
      .from("mission_audience")
      .select("mission_id, user_id")
      .in("mission_id", [...out.keys()]),
  );
  for (const r of rows) out.get(r.mission_id)?.userIds.add(r.user_id);
  return out;
}

/**
 * Whether a mission may go to a player (one user id) or a team (its members):
 * "except" needs no member in the list, "only" needs at least one.
 */
function audienceAllows(audiences: Audiences, missionId: number, userIds: string[]): boolean {
  const a = audiences.get(missionId);
  if (!a) return true;
  const hit = userIds.some((id) => a.userIds.has(id));
  return a.audience === "except" ? !hit : hit;
}

/** Per-mission count of individual assignments, and the users that already have one. */
async function individualUsage(admin: SupabaseClient) {
  const rows = check<{ mission_id: number; user_id: string }[]>(
    await admin
      .from("assignments")
      .select("mission_id, user_id, missions!inner(kind)")
      .eq("missions.kind", "individual")
      .not("user_id", "is", null),
  );
  const usage = new Map<number, number>();
  const users = new Set<string>();
  for (const r of rows) {
    usage.set(r.mission_id, (usage.get(r.mission_id) ?? 0) + 1);
    users.add(r.user_id);
  }
  return { usage, users };
}

async function insertUserAssignments(
  admin: SupabaseClient,
  rows: { mission_id: number; user_id: string }[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const res = await admin
    .from("assignments")
    .upsert(rows, { onConflict: "mission_id,user_id", ignoreDuplicates: true })
    .select("id");
  return check<{ id: number }[]>(res).length;
}

/** One assignment per (group, active group mission), only where missing. */
async function ensureGroupAssignments(admin: SupabaseClient, groupIds: number[]): Promise<number> {
  if (groupIds.length === 0) return 0;
  const audiences = await loadAudiences(admin);
  const members = check<{ group_id: number; user_id: string }[]>(
    await admin.from("group_members").select("group_id, user_id").in("group_id", groupIds),
  );
  const membersOf = new Map<number, string[]>(groupIds.map((id) => [id, []]));
  for (const m of members) membersOf.get(m.group_id)?.push(m.user_id);
  const missions = check<{ id: number }[]>(
    await admin
      .from("missions")
      .select("id")
      .eq("kind", "group")
      .eq("active", true)
      .is("wave_id", null),
  );
  const rows = groupIds.flatMap((group_id) =>
    missions
      .filter((m) => audienceAllows(audiences, m.id, membersOf.get(group_id) ?? []))
      .map((m) => ({ mission_id: m.id, group_id })),
  );
  if (rows.length === 0) return 0;
  const res = await admin
    .from("assignments")
    .upsert(rows, { onConflict: "mission_id,group_id", ignoreDuplicates: true })
    .select("id");
  return check<{ id: number }[]>(res).length;
}

/** Specific missions get an assignment for their target (only if missing). */
async function ensureSpecificAssignments(
  admin: SupabaseClient,
  onlyUserId?: string,
): Promise<number> {
  let q = admin
    .from("missions")
    .select("id, target_user_id, profiles!missions_target_user_id_fkey!inner(role)")
    .eq("kind", "specific")
    .eq("active", true)
    .not("target_user_id", "is", null)
    .eq("profiles.role", "guest");
  if (onlyUserId) q = q.eq("target_user_id", onlyUserId);
  const missions = check<{ id: number; target_user_id: string }[]>(await q);
  return insertUserAssignments(
    admin,
    missions.map((m) => ({ mission_id: m.id, user_id: m.target_user_id })),
  );
}

/** Non-wave individual "only" missions go to every chosen checked-in guest (only if missing). */
async function ensureOnlyAssignments(admin: SupabaseClient, onlyUserId?: string): Promise<number> {
  const missions = check<{ id: number }[]>(
    await admin
      .from("missions")
      .select("id")
      .eq("kind", "individual")
      .eq("active", true)
      .is("wave_id", null)
      .eq("audience", "only"),
  );
  if (missions.length === 0) return 0;
  let q = admin
    .from("mission_audience")
    .select("mission_id, user_id, profiles!inner(is_host, checked_in_at)")
    .in(
      "mission_id",
      missions.map((m) => m.id),
    )
    .eq("profiles.is_host", false)
    .eq("profiles.role", "guest")
    .not("profiles.checked_in_at", "is", null);
  if (onlyUserId) q = q.eq("user_id", onlyUserId);
  const rows = check<{ mission_id: number; user_id: string }[]>(await q);
  return insertUserAssignments(
    admin,
    rows.map((r) => ({ mission_id: r.mission_id, user_id: r.user_id })),
  );
}

async function groupSizes(admin: SupabaseClient): Promise<Counts[]> {
  const groups = check<{ id: number }[]>(await admin.from("groups").select("id"));
  const members = check<{ group_id: number }[]>(
    await admin.from("group_members").select("group_id"),
  );
  const sizes = new Map<number, number>(groups.map((g) => [g.id, 0]));
  for (const m of members) sizes.set(m.group_id, (sizes.get(m.group_id) ?? 0) + 1);
  return [...sizes.entries()].map(([groupId, size]) => ({ groupId, size }));
}

/** Per team: guests excluded ("except") from a group mission the team already holds. */
async function groupExclusions(
  admin: SupabaseClient,
  audiences: Audiences,
): Promise<Map<number, Set<string>>> {
  const out = new Map<number, Set<string>>();
  const exceptIds = [...audiences.entries()]
    .filter(([, a]) => a.audience === "except")
    .map(([id]) => id);
  if (exceptIds.length === 0) return out;
  const rows = check<{ mission_id: number; group_id: number }[]>(
    await admin
      .from("assignments")
      .select("mission_id, group_id")
      .in("mission_id", exceptIds)
      .not("group_id", "is", null),
  );
  for (const r of rows) {
    const set = out.get(r.group_id) ?? new Set<string>();
    for (const id of audiences.get(r.mission_id)!.userIds) set.add(id);
    out.set(r.group_id, set);
  }
  return out;
}

/**
 * Smallest team among those holding no group mission the player is excluded from;
 * the plain smallest team if every team conflicts.
 */
function pickTeamFor(
  sizes: Counts[],
  userId: string,
  exclusions: Map<number, Set<string>>,
  rng: Rng,
): number | null {
  const free = sizes.filter((g) => !exclusions.get(g.groupId)?.has(userId));
  return pickSmallestGroup(free.length > 0 ? free : sizes, rng);
}

async function createGroup(admin: SupabaseClient, name: string): Promise<number> {
  const res = await admin.from("groups").insert({ name }).select("id").single();
  if (res.error) throw new Error(res.error.message);
  return (res.data as { id: number }).id;
}

async function addMembers(admin: SupabaseClient, groupId: number, userIds: string[]) {
  if (userIds.length === 0) return;
  const res = await admin
    .from("group_members")
    .insert(userIds.map((user_id) => ({ group_id: groupId, user_id })));
  if (res.error) throw new Error(res.error.message);
}

/**
 * Idempotent. Returns total players and groups, and the number of assignment
 * rows created by this call.
 */
export async function startMissionsPhase(
  admin: SupabaseClient,
  rng: Rng = Math.random,
): Promise<{ players: number; groups: number; assignments: number }> {
  const settings = await loadSettings(admin);
  const players = check<{ id: string }[]>(
    await admin
      .from("profiles")
      .select("id")
      .eq("is_host", false)
      .eq("role", "guest")
      .not("checked_in_at", "is", null),
  ).map((p) => p.id);

  let created = 0;

  // Individual missions: only for players with none yet.
  const pool = await individualPool(admin);
  const { usage, users: withMissions } = await individualUsage(admin);
  const needing = players.filter((id) => !withMissions.has(id));
  const audiences = await loadAudiences(admin);
  const picks = pickIndividualMissions(
    pool,
    needing,
    settings.individual_per_player,
    rng,
    usage,
    (missionId, userId) => audienceAllows(audiences, missionId, [userId]),
  );
  created += await insertUserAssignments(
    admin,
    [...picks.entries()].flatMap(([user_id, ids]) =>
      ids.map((mission_id) => ({ mission_id, user_id })),
    ),
  );

  // Groups: only for players not in any group yet.
  const memberRows = check<{ user_id: string }[]>(
    await admin.from("group_members").select("user_id"),
  );
  const grouped = new Set(memberRows.map((m) => m.user_id));
  const ungrouped = players.filter((id) => !grouped.has(id));
  let sizes = await groupSizes(admin);
  if (ungrouped.length > 0) {
    if (sizes.length === 0) {
      const built = buildGroups(ungrouped, settings.group_size, rng);
      for (let i = 0; i < built.length; i++) {
        const groupId = await createGroup(admin, `Squadra ${i + 1}`);
        await addMembers(admin, groupId, built[i]);
      }
    } else {
      const exclusions = await groupExclusions(admin, audiences);
      for (const userId of ungrouped) {
        const groupId = pickTeamFor(sizes, userId, exclusions, rng)!;
        await addMembers(admin, groupId, [userId]);
        sizes = sizes.map((g) => (g.groupId === groupId ? { ...g, size: g.size + 1 } : g));
      }
    }
    sizes = await groupSizes(admin);
  }

  created += await ensureGroupAssignments(
    admin,
    sizes.map((g) => g.groupId),
  );
  created += await ensureSpecificAssignments(admin);
  created += await ensureOnlyAssignments(admin);

  const res = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
  if (res.error) throw new Error(res.error.message);

  return { players: players.length, groups: sizes.length, assignments: created };
}

export async function assignLateJoiner(
  admin: SupabaseClient,
  userId: string,
  rng: Rng = Math.random,
): Promise<void> {
  // Access users never get missions or a team (release_wave's group path relies on this).
  const who = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (who.error) throw new Error(who.error.message);
  if (!who.data || who.data.role !== "guest") return;

  const existing = await admin
    .from("assignments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (existing.error) throw new Error(existing.error.message);
  if ((existing.count ?? 0) > 0) return;

  const settings = await loadSettings(admin);
  const pool = await individualPool(admin);
  const { usage } = await individualUsage(admin);
  const audiences = await loadAudiences(admin);
  const picks = pickIndividualMissions(
    pool,
    [userId],
    settings.individual_per_player,
    rng,
    usage,
    (missionId, id) => audienceAllows(audiences, missionId, [id]),
  );
  await insertUserAssignments(
    admin,
    (picks.get(userId) ?? []).map((mission_id) => ({ mission_id, user_id: userId })),
  );

  const member = await admin
    .from("group_members")
    .select("group_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (member.error) throw new Error(member.error.message);
  if (!member.data) {
    const sizes = await groupSizes(admin);
    const exclusions = await groupExclusions(admin, audiences);
    const groupId =
      pickTeamFor(sizes, userId, exclusions, rng) ?? (await createGroup(admin, "Squadra 1"));
    await addMembers(admin, groupId, [userId]);
    await ensureGroupAssignments(admin, [groupId]);
  }
  await ensureSpecificAssignments(admin, userId);
  await ensureOnlyAssignments(admin, userId);
  await ensureReleasedWaveAssignments(admin, userId);
}

/**
 * Individual missions of already released waves for the late joiner:
 * "only" missions (any target mode) if the player is in the list; other missions
 * only from "all" waves, respecting "except".
 */
async function ensureReleasedWaveAssignments(admin: SupabaseClient, userId: string) {
  const waves = check<{ id: number; target_mode: "all" | "random" }[]>(
    await admin.from("waves").select("id, target_mode").eq("status", "released"),
  );
  if (waves.length === 0) return;
  const allWaves = new Set(waves.filter((w) => w.target_mode === "all").map((w) => w.id));
  const missions = check<{ id: number; wave_id: number; audience: string }[]>(
    await admin
      .from("missions")
      .select("id, wave_id, audience")
      .eq("kind", "individual")
      .eq("active", true)
      .in(
        "wave_id",
        waves.map((w) => w.id),
      ),
  );
  const audiences = await loadAudiences(admin);
  await insertUserAssignments(
    admin,
    missions
      .filter((m) => m.audience === "only" || allWaves.has(m.wave_id))
      .filter((m) => audienceAllows(audiences, m.id, [userId]))
      .map((m) => ({ mission_id: m.id, user_id: userId })),
  );
}

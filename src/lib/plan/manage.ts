import type { SupabaseClient } from "@supabase/supabase-js";
import {
  audienceAllows,
  pickTeamFor,
  type Audiences,
  type Rng,
} from "@/lib/missions/assign";
import { teamLabel } from "@/lib/missions/commands";
import { guestLabel } from "@/lib/profile/label";
import {
  generatePlan,
  mandatoryPointsByGuest,
  planTimesForLateGuest,
  type PlanMission,
} from "./generate";
import { pickPointsMissions, planLevel } from "./points";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

type Settings = {
  phase: "arrival" | "missions" | "finished";
  individual_per_player: number;
  group_size: number;
  plan_window_start: string | null;
  plan_window_end: string | null;
  plan_generated_at: string | null;
  plan_stale: boolean;
  plan_points_level: number | null;
};

async function loadSettings(admin: SupabaseClient): Promise<Settings> {
  const res = await admin
    .from("event_settings")
    .select(
      "phase, individual_per_player, group_size, plan_window_start, plan_window_end, plan_generated_at, plan_stale, plan_points_level",
    )
    .eq("id", 1)
    .single();
  if (res.error) throw new Error(res.error.message);
  return res.data as Settings;
}

const validWindow = (start: string | null, end: string | null) =>
  start !== null &&
  end !== null &&
  !Number.isNaN(Date.parse(start)) &&
  !Number.isNaN(Date.parse(end)) &&
  Date.parse(end) > Date.parse(start);

/** The stored window, or the default one: from the next whole minute, three hours long. */
function windowOrDefault(s: Settings, now: Date): { start: string; end: string; isDefault: boolean } {
  if (validWindow(s.plan_window_start, s.plan_window_end)) {
    return { start: s.plan_window_start!, end: s.plan_window_end!, isDefault: false };
  }
  const start = Math.ceil(now.getTime() / MINUTE) * MINUTE;
  return {
    start: new Date(start).toISOString(),
    end: new Date(start + 3 * HOUR).toISOString(),
    isDefault: true,
  };
}

/** Eligible guests: role guest, not host, not disabled (arrived or not). */
async function eligibleGuests(admin: SupabaseClient) {
  return check<{ id: string; display_name: string; nickname: string | null }[]>(
    await admin
      .from("profiles")
      .select("id, display_name, nickname")
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null),
  );
}

type MissionRow = {
  id: number;
  kind: "individual" | "specific" | "group" | "duel";
  recipients: "normal" | "all" | "random";
  random_count: number | null;
  audience: "all" | "except" | "only";
  target_user_id: string | null;
  suggested_at: string | null;
  points: number;
  title: string;
};

async function loadActiveMissions(admin: SupabaseClient): Promise<PlanMission[]> {
  const missions = check<MissionRow[]>(
    await admin
      .from("missions")
      .select("id, kind, recipients, random_count, audience, target_user_id, suggested_at, points, title")
      .eq("active", true)
      .order("id"),
  );
  const audienceRows = check<{ mission_id: number; user_id: string }[]>(
    await admin.from("mission_audience").select("mission_id, user_id"),
  );
  const byMission = new Map<number, string[]>();
  for (const r of audienceRows) byMission.set(r.mission_id, [...(byMission.get(r.mission_id) ?? []), r.user_id]);
  return missions.map((m) => ({
    id: m.id,
    kind: m.kind,
    recipients: m.recipients,
    randomCount: m.random_count,
    audience: m.audience,
    audienceUsers: byMission.get(m.id) ?? [],
    targetUserId: m.target_user_id,
    suggestedAt: m.suggested_at,
    points: m.points,
  }));
}

function audiencesOf(missions: PlanMission[]): Audiences {
  return new Map(
    missions
      .filter((m) => m.audience !== "all")
      .map((m) => [
        m.id,
        { audience: m.audience as "except" | "only", userIds: new Set(m.audienceUsers) },
      ]),
  );
}

export async function setPlanWindowCore(
  admin: SupabaseClient,
  start: string | null,
  end: string | null,
): Promise<{ error: "invalid" | null }> {
  if (start === null && end === null) {
    const res = await admin
      .from("event_settings")
      .update({ plan_window_start: null, plan_window_end: null })
      .eq("id", 1);
    if (res.error) throw new Error(res.error.message);
    return { error: null };
  }
  if (!validWindow(start, end)) return { error: "invalid" };
  const res = await admin
    .from("event_settings")
    .update({
      plan_window_start: new Date(start!).toISOString(),
      plan_window_end: new Date(end!).toISOString(),
    })
    .eq("id", 1);
  if (res.error) throw new Error(res.error.message);
  return { error: null };
}

/**
 * Builds (or rebuilds) the whole plan: teams, group rows and mission rows. Creates
 * no assignment and no notification. Only in the arrival phase and while no row
 * has been released.
 */
export async function generatePlanCore(
  admin: SupabaseClient,
  now: Date = new Date(),
  rng: Rng = Math.random,
  /** Only the automatic generation at game start may fall back to the default window. */
  opts: { allowDefaultWindow?: boolean } = {},
): Promise<{
  error: "wrong_phase" | "already_started" | "leftover_assignments" | "no_window" | null;
  rows?: number;
  teams?: number;
}> {
  const settings = await loadSettings(admin);
  if (settings.phase !== "arrival") return { error: "wrong_phase" };
  if (!opts.allowDefaultWindow && !validWindow(settings.plan_window_start, settings.plan_window_end)) {
    return { error: "no_window" };
  }
  const released = await admin
    .from("mission_plan")
    .select("id", { count: "exact", head: true })
    .eq("status", "released");
  if (released.error) throw new Error(released.error.message);
  if ((released.count ?? 0) > 0) return { error: "already_started" };
  // Leftover assignments (an old-style start): wiping the teams would cascade-delete them.
  const assigned = await admin.from("assignments").select("id", { count: "exact", head: true });
  if (assigned.error) throw new Error(assigned.error.message);
  if ((assigned.count ?? 0) > 0) return { error: "leftover_assignments" };

  const win = windowOrDefault(settings, now);
  const guests = (await eligibleGuests(admin)).map((g) => g.id);
  const missions = await loadActiveMissions(admin);
  const plan = generatePlan(
    {
      guests,
      missions,
      individualPerPlayer: settings.individual_per_player,
      groupSize: settings.group_size,
      windowStart: win.start,
      windowEnd: win.end,
    },
    rng,
  );

  // Not current any more until the final update: a failure midway leaves no plan that looks valid.
  const unset = await admin.from("event_settings").update({ plan_generated_at: null }).eq("id", 1);
  if (unset.error) throw new Error(unset.error.message);

  // Wipe the old plan and teams.
  const del = [
    await admin.from("mission_plan").delete().gte("id", 0),
    await admin.from("group_members").delete().gte("group_id", 0),
    await admin.from("groups").delete().gte("id", 0),
  ];
  for (const d of del) if (d.error) throw new Error(d.error.message);

  const groupIds: number[] = [];
  for (let i = 0; i < plan.teams.length; i++) {
    const g = await admin.from("groups").insert({ name: `Squadra ${i + 1}` }).select("id").single();
    if (g.error) throw new Error(g.error.message);
    const id = (g.data as { id: number }).id;
    groupIds.push(id);
    const m = await admin
      .from("group_members")
      .insert(plan.teams[i].map((user_id) => ({ group_id: id, user_id })));
    if (m.error) throw new Error(m.error.message);
  }

  if (plan.rows.length > 0) {
    const ins = await admin.from("mission_plan").insert(
      plan.rows.map((r) => ({
        mission_id: r.missionId,
        target: r.target,
        user_id: r.userId ?? null,
        user2_id: r.userId2 ?? null,
        group_id: r.teamIndex === undefined ? null : groupIds[r.teamIndex],
        random_count: r.randomCount ?? null,
        planned_at: r.plannedAt,
        points: r.points ?? null,
      })),
    );
    if (ins.error) throw new Error(ins.error.message);
  }

  // Not touching individual_per_player / group_size here: that would re-mark the plan stale.
  const up = await admin
    .from("event_settings")
    .update({
      plan_window_start: win.start,
      plan_window_end: win.end,
      plan_generated_at: now.toISOString(),
      plan_points_level: plan.level,
      plan_stale: false,
    })
    .eq("id", 1);
  if (up.error) throw new Error(up.error.message);
  return { error: null, rows: plan.rows.length, teams: plan.teams.length };
}

export async function editPlanRowCore(
  admin: SupabaseClient,
  id: number,
  patch: { plannedAt?: string; userId?: string; userId2?: string; groupId?: number },
  now: Date = new Date(),
): Promise<{ error: "not_found" | "not_allowed" | "invalid" | "duplicate" | null }> {
  const found = await admin
    .from("mission_plan")
    .select("id, mission_id, target, status, group_id, user_id, user2_id")
    .eq("id", id)
    .maybeSingle();
  if (found.error) throw new Error(found.error.message);
  if (!found.data) return { error: "not_found" };
  const row = found.data as {
    mission_id: number | null;
    target: string;
    status: string;
    group_id: number | null;
    user_id: string | null;
    user2_id: string | null;
  };
  if (row.status !== "planned" && row.status !== "waiting") return { error: "not_allowed" };
  const needsMissions =
    patch.userId !== undefined || patch.userId2 !== undefined || patch.groupId !== undefined;
  const missions = needsMissions ? await loadActiveMissions(admin) : [];

  const update: Record<string, unknown> = {};
  if (patch.plannedAt !== undefined) {
    if (Number.isNaN(Date.parse(patch.plannedAt))) return { error: "invalid" };
    update.planned_at = new Date(patch.plannedAt).toISOString();
    // Moved to a time still to come: no longer waiting (the engine re-marks it if still absent).
    if (row.status === "waiting" && Date.parse(patch.plannedAt) > now.getTime()) update.status = "planned";
  }
  if (patch.userId !== undefined || patch.userId2 !== undefined) {
    const isDuel = row.target === "duel";
    if (row.target !== "user" && !isDuel) return { error: "invalid" };
    if (patch.userId2 !== undefined && !isDuel) return { error: "invalid" };
    // A specific mission always goes to its own target (the engine reads missions.target_user_id).
    if (row.mission_id !== null && !isDuel) {
      const k = await admin.from("missions").select("kind").eq("id", row.mission_id).maybeSingle();
      if (k.error) throw new Error(k.error.message);
      if ((k.data as { kind: string } | null)?.kind === "specific") return { error: "invalid" };
    }
    const eligible = await eligibleGuests(admin);
    const pick = (wanted: string): string | null => {
      const guest = eligible.find((g) => g.id === wanted);
      if (!guest) return null;
      if (row.mission_id !== null && !audienceAllows(audiencesOf(missions), row.mission_id, [guest.id])) return null;
      return guest.id;
    };
    if (patch.userId !== undefined) {
      const id1 = pick(patch.userId);
      if (id1 === null) return { error: "invalid" };
      if (!isDuel && row.mission_id !== null && id1 !== row.user_id) {
        // A guest who already holds the mission would make this row a no-op "Partita".
        const held = await admin
          .from("mission_plan")
          .select("id", { count: "exact", head: true })
          .eq("mission_id", row.mission_id)
          .eq("user_id", id1)
          .neq("id", id)
          .neq("status", "cancelled");
        if (held.error) throw new Error(held.error.message);
        const assigned = await admin
          .from("assignments")
          .select("id", { count: "exact", head: true })
          .eq("mission_id", row.mission_id)
          .eq("user_id", id1);
        if (assigned.error) throw new Error(assigned.error.message);
        if ((held.count ?? 0) > 0 || (assigned.count ?? 0) > 0) return { error: "duplicate" };
      }
      update.user_id = id1;
    }
    if (patch.userId2 !== undefined) {
      const id2 = pick(patch.userId2);
      if (id2 === null) return { error: "invalid" };
      update.user2_id = id2;
    }
    if (isDuel) {
      const first = (update.user_id as string | undefined) ?? row.user_id;
      const second = (update.user2_id as string | undefined) ?? row.user2_id;
      if (first === second) return { error: "invalid" };
    }
  }
  if (patch.groupId !== undefined && patch.groupId !== row.group_id) {
    if (row.target !== "group") return { error: "invalid" };
    const g = await admin.from("groups").select("id").eq("id", patch.groupId).maybeSingle();
    if (g.error) throw new Error(g.error.message);
    if (!g.data) return { error: "invalid" };
    if (row.mission_id !== null) {
      // Same audience rule as generation: the team as a whole must be allowed.
      const members = check<{ user_id: string }[]>(
        await admin.from("group_members").select("user_id").eq("group_id", patch.groupId),
      ).map((m) => m.user_id);
      if (!audienceAllows(audiencesOf(missions), row.mission_id, members)) return { error: "invalid" };
      // A team that already holds the mission would make this row a no-op "Partita".
      const held = await admin
        .from("mission_plan")
        .select("id", { count: "exact", head: true })
        .eq("mission_id", row.mission_id)
        .eq("group_id", patch.groupId)
        .neq("id", id)
        .neq("status", "cancelled");
      if (held.error) throw new Error(held.error.message);
      const assigned = await admin
        .from("assignments")
        .select("id", { count: "exact", head: true })
        .eq("mission_id", row.mission_id)
        .eq("group_id", patch.groupId);
      if (assigned.error) throw new Error(assigned.error.message);
      if ((held.count ?? 0) > 0 || (assigned.count ?? 0) > 0) return { error: "duplicate" };
    }
    update.group_id = patch.groupId;
  }
  if (Object.keys(update).length === 0) return { error: null };
  // Only while still unreleased: the engine may have released it since the read above.
  const res = await admin
    .from("mission_plan")
    .update(update)
    .eq("id", id)
    .in("status", ["planned", "waiting"])
    .select("id");
  if (res.error) throw new Error(res.error.message);
  if ((res.data ?? []).length === 0) return { error: "not_allowed" };
  return { error: null };
}

/**
 * Adds a guest to an existing plan (any phase): smallest team plus individual rows
 * in the part of the window not yet passed. No plan, or a non-guest: nothing. Never
 * creates assignments or notifications; the engine releases due rows.
 */
export async function addGuestToPlanCore(
  admin: SupabaseClient,
  userId: string,
  now: Date = new Date(),
  rng: Rng = Math.random,
): Promise<void> {
  const settings = await loadSettings(admin);
  if (!settings.plan_generated_at) return;
  const guest = (await eligibleGuests(admin)).find((g) => g.id === userId);
  if (!guest) return;

  const missions = await loadActiveMissions(admin);
  const audiences = audiencesOf(missions);

  // Team: the smallest one, avoiding teams holding a group mission the guest is excluded from.
  const member = await admin.from("group_members").select("group_id").eq("user_id", userId).maybeSingle();
  if (member.error) throw new Error(member.error.message);
  if (!member.data) {
    const groups = check<{ id: number }[]>(await admin.from("groups").select("id"));
    const memberRows = check<{ group_id: number; user_id: string }[]>(
      await admin.from("group_members").select("group_id, user_id"),
    );
    let groupId: number;
    if (groups.length === 0) {
      const g = await admin.from("groups").insert({ name: "Squadra 1" }).select("id").single();
      if (g.error) throw new Error(g.error.message);
      groupId = (g.data as { id: number }).id;
    } else {
      const membersOf = new Map<number, string[]>(groups.map((g) => [g.id, []]));
      for (const m of memberRows) membersOf.get(m.group_id)?.push(m.user_id);
      const exceptGroup = missions.filter((m) => m.kind === "group" && m.audience === "except");
      const exclusions = new Map<number, Set<string>>();
      for (const [gid, members] of membersOf) {
        const set = new Set<string>();
        for (const m of exceptGroup) {
          if (audienceAllows(audiences, m.id, members)) m.audienceUsers.forEach((u) => set.add(u));
        }
        exclusions.set(gid, set);
      }
      const sizes = [...membersOf].map(([gid, ms]) => ({ groupId: gid, size: ms.length }));
      groupId = pickTeamFor(sizes, userId, exclusions, rng)!;
    }
    const ins = await admin.from("group_members").insert({ group_id: groupId, user_id: userId });
    if (ins.error) throw new Error(ins.error.message);
  }

  // Individual rows, unless the guest already has some (idempotent).
  const own = await admin
    .from("mission_plan")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (own.error) throw new Error(own.error.message);
  if ((own.count ?? 0) > 0) return;

  const win = windowOrDefault(settings, now);
  const poolMissions = missions.filter(
    (m) => m.kind === "individual" && m.recipients === "normal" && m.audience !== "only",
  );
  const usageRows = check<{ mission_id: number | null }[]>(
    await admin.from("mission_plan").select("mission_id").eq("target", "user"),
  );
  const usage = new Map<number, number>();
  for (const r of usageRows) {
    if (r.mission_id !== null) usage.set(r.mission_id, (usage.get(r.mission_id) ?? 0) + 1);
  }
  const onlyMissions = missions.filter(
    (m) =>
      m.kind === "individual" &&
      m.recipients === "normal" &&
      m.audience === "only" &&
      m.audienceUsers.includes(userId),
  );
  // Specific missions are not inserted for a late guest, so only the "only" ones count.
  const mandatory = onlyMissions.reduce((sum, m) => sum + m.points, 0);
  let level = settings.plan_points_level;
  if (level === null) {
    const everyone = (await eligibleGuests(admin)).map((g) => g.id);
    level = planLevel({
      poolPoints: poolMissions.map((m) => m.points),
      perPlayer: Math.max(0, settings.individual_per_player),
      mandatoryByGuest: [...mandatoryPointsByGuest(missions, everyone).values()],
    });
  }
  const picked = pickPointsMissions(
    {
      pool: poolMissions
        .filter((m) => audienceAllows(audiences, m.id, [userId]))
        .map((m) => ({ id: m.id, points: m.points })),
      target: level - mandatory,
      perPlayer: Math.max(0, settings.individual_per_player),
      usage,
    },
    rng,
  );
  const ids = [...picked, ...onlyMissions.map((m) => m.id)];
  const pointsOf = new Map(missions.map((m) => [m.id, m.points]));
  if (ids.length === 0) return;
  const times = planTimesForLateGuest(
    { individualMissionIds: ids, windowStart: win.start, windowEnd: win.end, now: now.toISOString() },
    rng,
  );
  const ins = await admin.from("mission_plan").insert(
    ids.map((mission_id, i) => ({
      mission_id,
      target: "user",
      user_id: userId,
      planned_at: times[i],
      points: pointsOf.get(mission_id) ?? null,
    })),
  );
  if (ins.error) throw new Error(ins.error.message);
}

export type PlanRowView = {
  id: number;
  missionId: number | null;
  missionTitle: string;
  target: "user" | "group" | "all" | "random" | "duel";
  userId: string | null;
  /** The second duellist, `duel` rows only. */
  userId2: string | null;
  groupId: number | null;
  randomCount: number | null;
  /** Human label: guest, team name, "Tutti" or "{n} a caso". */
  recipientLabel: string;
  plannedAt: string;
  status: "planned" | "waiting" | "released" | "cancelled";
  releasedAt: string | null;
  /** For `user` and `duel` rows: eligible guests the mission audience allows (recipient select). */
  allowedGuests?: { id: string; label: string }[];
  /** The host may pick another recipient: `group` rows, and `user` rows of non-specific missions and `duel` rows. */
  canChangeRecipient: boolean;
};

export type PlanView = {
  window: { start: string | null; end: string | null };
  /** A window is saved and its end is already in the past. */
  windowPassed: boolean;
  generatedAt: string | null;
  stale: boolean;
  phase: "arrival" | "missions" | "finished";
  /** True once any row has been released: the plan can no longer be regenerated. */
  locked: boolean;
  rows: PlanRowView[];
  teams: { id: number; name: string; members: { id: string; label: string }[] }[];
  /** `scheduled` = planned + waiting (still to go). */
  counts: {
    total: number;
    scheduled: number;
    planned: number;
    waiting: number;
    released: number;
    cancelled: number;
  };
  /** Points each eligible guest can earn from their individual plan rows (cancelled rows excluded). */
  points: { level: number | null; guests: { id: string; label: string; points: number }[] };
};

/** True when a window end is saved and already past: the host should update it before starting. */
export function windowHasPassed(end: string | null, now: Date = new Date()): boolean {
  return end !== null && !Number.isNaN(Date.parse(end)) && Date.parse(end) < now.getTime();
}

export async function loadPlanCore(admin: SupabaseClient, now: Date = new Date()): Promise<PlanView> {
  const settings = await loadSettings(admin);
  const rows = check<
    {
      id: number;
      mission_id: number | null;
      target: PlanRowView["target"];
      user_id: string | null;
      user2_id: string | null;
      group_id: number | null;
      random_count: number | null;
      planned_at: string;
      status: PlanRowView["status"];
      released_at: string | null;
      points: number | null;
    }[]
  >(await admin.from("mission_plan").select("*").order("planned_at").order("id"));
  const missions = check<{ id: number; title: string; kind: MissionRow["kind"] }[]>(
    await admin.from("missions").select("id, title, kind"),
  );
  const titles = new Map(missions.map((m) => [m.id, m.title]));
  const kinds = new Map(missions.map((m) => [m.id, m.kind]));
  const profiles = check<{ id: string; display_name: string; nickname: string | null }[]>(
    await admin.from("profiles").select("id, display_name, nickname"),
  );
  const labels = new Map(profiles.map((p) => [p.id, guestLabel(p.display_name, p.nickname)]));
  const groups = check<{ id: number; name: string | null }[]>(
    await admin.from("groups").select("id, name").order("id"),
  );
  const members = check<{ group_id: number; user_id: string }[]>(
    await admin.from("group_members").select("group_id, user_id"),
  );
  const teamName = new Map(groups.map((g) => [g.id, teamLabel(g)]));

  const eligible = (await eligibleGuests(admin))
    .map((g) => ({ id: g.id, label: guestLabel(g.display_name, g.nickname) }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
  const audiences = audiencesOf(await loadActiveMissions(admin));

  const rowViews: PlanRowView[] = rows.map((r) => {
    let recipientLabel: string;
    if (r.target === "all") recipientLabel = "Tutti";
    else if (r.target === "random") recipientLabel = `${r.random_count ?? 1} a caso`;
    else if (r.target === "group") recipientLabel = (r.group_id !== null && teamName.get(r.group_id)) || "Squadra rimossa";
    else if (r.target === "duel") {
      const side = (id: string | null) => (id !== null && labels.get(id)) || "Ospite rimosso";
      recipientLabel = `${side(r.user_id)} vs ${side(r.user2_id)}`;
    } else recipientLabel = (r.user_id !== null && labels.get(r.user_id)) || "Ospite rimosso";
    return {
      id: r.id,
      missionId: r.mission_id,
      missionTitle: (r.mission_id !== null && titles.get(r.mission_id)) || "Missione eliminata",
      target: r.target,
      userId: r.user_id,
      userId2: r.user2_id,
      groupId: r.group_id,
      randomCount: r.random_count,
      recipientLabel,
      plannedAt: r.planned_at,
      status: r.status,
      releasedAt: r.released_at,
      allowedGuests:
        (r.target === "user" || r.target === "duel") && r.mission_id !== null
          ? eligible.filter((g) => audienceAllows(audiences, r.mission_id!, [g.id]))
          : undefined,
      canChangeRecipient:
        r.target === "group" ||
        r.target === "duel" ||
        (r.target === "user" && r.mission_id !== null && kinds.get(r.mission_id) !== "specific"),
    };
  });
  const earned = new Map<string, number>();
  for (const r of rows) {
    if (r.target !== "user" || r.status === "cancelled" || r.user_id === null || r.mission_id === null) continue;
    earned.set(r.user_id, (earned.get(r.user_id) ?? 0) + (r.points ?? 0));
  }
  const count = (s: PlanRowView["status"]) => rowViews.filter((r) => r.status === s).length;
  return {
    window: { start: settings.plan_window_start, end: settings.plan_window_end },
    windowPassed: windowHasPassed(settings.plan_window_end, now),
    generatedAt: settings.plan_generated_at,
    stale: settings.plan_stale,
    phase: settings.phase,
    locked: count("released") > 0,
    rows: rowViews,
    teams: groups.map((g) => ({
      id: g.id,
      name: teamName.get(g.id)!,
      members: members
        .filter((m) => m.group_id === g.id)
        .map((m) => ({ id: m.user_id, label: labels.get(m.user_id) ?? "?" })),
    })),
    counts: {
      total: rowViews.length,
      scheduled: count("planned") + count("waiting"),
      planned: count("planned"),
      waiting: count("waiting"),
      released: count("released"),
      cancelled: count("cancelled"),
    },
    points: {
      level: settings.plan_points_level,
      guests: eligible.map((g) => ({ id: g.id, label: g.label, points: earned.get(g.id) ?? 0 })),
    },
  };
}

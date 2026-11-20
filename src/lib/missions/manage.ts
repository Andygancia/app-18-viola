import type { SupabaseClient } from "@supabase/supabase-js";

export type MissionInput = {
  id?: number;
  kind: "individual" | "specific" | "group" | "duel";
  title: string;
  description: string;
  points: number;
  requiresPhoto: boolean;
  /** Prova testuale; omitted means false. Mutually exclusive with requiresPhoto. */
  requiresText?: boolean;
  targetUserId?: string;
  active: boolean;
  durationMinutes?: number | null;
  deadlineAt?: string | null;
  recipients?: "normal" | "all" | "random";
  randomCount?: number | null;
  /** Per-mission approval; omitted on update keeps the stored value. Duels are always approved. */
  autoApprove?: boolean;
  /** 1-3; omitted means 1 on create and leaves the stored value on update. */
  difficulty?: number;
};

export type UpsertResult = { ok: true; id: number } | { ok: false; error: "invalid" };

const KINDS = ["individual", "specific", "group", "duel"];

/**
 * Creates or updates a mission. A specific mission never gets an assignment here when a plan
 * exists: it goes through a plan row and the release engine. `engine` runs release_due_plan
 * (service role); it defaults to `client`.
 */
export async function upsertMissionCore(
  client: SupabaseClient,
  input: MissionInput,
  engine?: SupabaseClient,
): Promise<UpsertResult> {
  const invalid = { ok: false, error: "invalid" } as const;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description : "";
  if (title.length < 1 || title.length > 120) return invalid;
  if (description.length > 1000) return invalid;
  if (!Number.isInteger(input.points) || input.points < 1 || input.points > 1000) return invalid;
  if (!KINDS.includes(input.kind)) return invalid;
  if (input.id !== undefined && !Number.isInteger(input.id)) return invalid;
  const specific = input.kind === "specific";
  if (specific && !input.targetUserId) return invalid;
  if (input.kind === "duel" && input.targetUserId) return invalid;

  const durationMinutes = input.durationMinutes ?? null;
  if (
    durationMinutes !== null &&
    (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440)
  ) {
    return invalid;
  }
  const deadlineAt = input.deadlineAt ?? null;
  if (
    deadlineAt !== null &&
    (typeof deadlineAt !== "string" || Number.isNaN(Date.parse(deadlineAt)))
  ) {
    return invalid;
  }
  const recipients = specific ? "normal" : (input.recipients ?? "normal");
  if (!["normal", "all", "random"].includes(recipients)) return invalid;
  let randomCount: number | null = null;
  if (recipients === "random") {
    randomCount = input.randomCount ?? null;
    if (randomCount === null || !Number.isInteger(randomCount) || randomCount < 1 || randomCount > 1000) {
      return invalid;
    }
  }

  if (input.autoApprove !== undefined && typeof input.autoApprove !== "boolean") return invalid;
  if (input.requiresText !== undefined && typeof input.requiresText !== "boolean") return invalid;
  if (input.requiresPhoto && input.requiresText) return invalid;
  if (
    input.difficulty !== undefined &&
    (!Number.isInteger(input.difficulty) || input.difficulty < 1 || input.difficulty > 3)
  ) {
    return invalid;
  }
  const isDuel = input.kind === "duel";

  const row: {
    kind: MissionInput["kind"];
    title: string;
    description: string;
    points: number;
    requires_photo: boolean;
    requires_text: boolean;
    target_user_id: string | null;
    active: boolean;
    duration_minutes: number | null;
    deadline_at: string | null;
    recipients: string;
    random_count: number | null;
    auto_approve?: boolean;
    difficulty?: number;
  } = {
    kind: input.kind,
    title,
    description,
    points: input.points,
    requires_photo: input.requiresPhoto,
    requires_text: input.requiresText ?? false,
    target_user_id: specific ? input.targetUserId! : null,
    active: input.active,
    duration_minutes: durationMinutes,
    deadline_at: deadlineAt === null ? null : new Date(deadlineAt).toISOString(),
    recipients,
    random_count: randomCount,
  };
  if (input.difficulty !== undefined) row.difficulty = input.difficulty;
  if (isDuel) row.auto_approve = false;
  else if (input.autoApprove !== undefined) row.auto_approve = input.autoApprove;

  let id: number;
  let previousTarget: string | null = null;
  if (input.id !== undefined) {
    const { data: prev } = await client
      .from("missions")
      .select("target_user_id")
      .eq("id", input.id)
      .maybeSingle();
    previousTarget = (prev?.target_user_id as string | null | undefined) ?? null;
    const { error } = await client.from("missions").update(row).eq("id", input.id);
    if (error) throw new Error(error.message);
    id = input.id;
  } else {
    const { data, error } = await client.from("missions").insert({ auto_approve: false, ...row }).select("id").single();
    if (error) throw new Error(error.message);
    id = data.id as number;
  }

  // Target changed: drop the old target's assignment unless it already has submissions.
  if (previousTarget && previousTarget !== (specific ? input.targetUserId : null)) {
    const { data: old, error: oErr } = await client
      .from("assignments")
      .select("id")
      .eq("mission_id", id)
      .eq("user_id", previousTarget);
    if (oErr) throw new Error(oErr.message);
    for (const a of old ?? []) {
      const { count, error: cErr } = await client
        .from("submissions")
        .select("id", { count: "exact", head: true })
        .eq("assignment_id", a.id);
      if (cErr) throw new Error(cErr.message);
      if ((count ?? 0) === 0) {
        const { error } = await client.from("assignments").delete().eq("id", a.id);
        if (error) throw new Error(error.message);
      }
    }
  }

  if (specific) {
    const mode =
      input.id === undefined ? "created" : previousTarget !== input.targetUserId ? "retargeted" : "edited";
    await syncSpecificPlan(client, engine ?? client, id, input.targetUserId!, mode, input.points);
  }
  return { ok: true, id };
}

/**
 * Keeps the plan in step with a saved specific mission.
 *   created: a `user` row at the database time; retargeted: unreleased rows move to the new
 *   target, or a new row at the database time when none is left (already released or cancelled);
 *   edited (same target): nothing, so a save never releases early.
 * In the missions phase the engine then runs, so presence and active rules apply.
 * Without a plan: arrival does nothing (generation includes it); a legacy missions phase with no
 * plan assigns directly as before, on create or retarget only.
 */
async function syncSpecificPlan(
  client: SupabaseClient,
  engine: SupabaseClient,
  missionId: number,
  targetUserId: string,
  mode: "created" | "retargeted" | "edited",
  points: number,
): Promise<void> {
  if (mode === "edited") return;
  const s = await client
    .from("event_settings")
    .select("phase, plan_generated_at")
    .eq("id", 1)
    .single();
  if (s.error) throw new Error(s.error.message);
  const { phase, plan_generated_at } = s.data as { phase: string; plan_generated_at: string | null };

  if (!plan_generated_at) {
    if (phase !== "missions") return;
    const { error } = await client
      .from("assignments")
      .upsert(
        { mission_id: missionId, user_id: targetUserId },
        { onConflict: "mission_id,user_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
    return;
  }

  let moved = 0;
  if (mode === "retargeted") {
    const up = await client
      .from("mission_plan")
      .update({ user_id: targetUserId, points })
      .eq("mission_id", missionId)
      .in("status", ["planned", "waiting"])
      .select("id");
    if (up.error) throw new Error(up.error.message);
    moved = (up.data ?? []).length;
  }
  if (moved === 0) {
    const t = await client.rpc("server_now");
    if (t.error) throw new Error(t.error.message);
    const ins = await client
      .from("mission_plan")
      .insert({ mission_id: missionId, target: "user", user_id: targetUserId, planned_at: t.data, points });
    if (ins.error) throw new Error(ins.error.message);
  }
  if (phase === "missions") {
    const r = await engine.rpc("release_due_plan");
    if (r.error) throw new Error(r.error.message);
  }
}

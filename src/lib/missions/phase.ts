import type { SupabaseClient } from "@supabase/supabase-js";
import { addGuestToPlanCore, generatePlanCore } from "@/lib/plan/manage";
import type { Rng } from "./assign";

type Opts = { now?: Date; rng?: Rng };

/** Thrown by startMissionsPhase when no plan exists and none can be generated. */
export const PLAN_NOT_GENERATED = "plan_not_generated";

/**
 * Runs the release engine once. Without `now` the database clock is used. The engine does
 * nothing outside the missions phase.
 */
async function releaseDuePlan(admin: SupabaseClient, now?: Date): Promise<number> {
  const res = await admin.rpc("release_due_plan", now ? { p_now: now.toISOString() } : {});
  if (res.error) throw new Error(res.error.message);
  return (res.data as number | null) ?? 0;
}

async function countOf(q: PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const res = await q;
  if (res.error) throw new Error(res.error.message);
  return res.count ?? 0;
}

/**
 * Eligible guests (role guest, not host, not disabled) with no team or no plan rows yet, e.g.
 * re-enabled after generation: added to the plan. Idempotent; assigns nothing.
 */
async function addMissingGuests(admin: SupabaseClient, now: Date, rng?: Rng): Promise<void> {
  const guests = await admin
    .from("profiles")
    .select("id")
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null);
  if (guests.error) throw new Error(guests.error.message);
  const members = await admin.from("group_members").select("user_id");
  if (members.error) throw new Error(members.error.message);
  const rows = await admin.from("mission_plan").select("user_id").not("user_id", "is", null);
  if (rows.error) throw new Error(rows.error.message);
  const inTeam = new Set((members.data as { user_id: string }[]).map((m) => m.user_id));
  const withRows = new Set((rows.data as { user_id: string }[]).map((r) => r.user_id));
  for (const { id } of guests.data as { id: string }[]) {
    if (!inTeam.has(id) || !withRows.has(id)) await addGuestToPlanCore(admin, id, now, rng);
  }
}

/**
 * Starts the game. Generates the plan first when none exists (default window if unset), adds
 * eligible guests missing from it, then flips the phase to missions and runs the engine once so
 * past-due rows fire at once.
 * Creates no assignment by itself: `assignments` is what that engine run released.
 * Idempotent. Throws Error(PLAN_NOT_GENERATED), leaving the phase as it was, when there is no
 * plan and generation is refused.
 */
export async function startMissionsPhase(
  admin: SupabaseClient,
  opts: Opts = {},
): Promise<{ players: number; groups: number; assignments: number }> {
  const now = opts.now ?? new Date();
  const s = await admin.from("event_settings").select("plan_generated_at").eq("id", 1).single();
  if (s.error) throw new Error(s.error.message);
  if (!(s.data as { plan_generated_at: string | null }).plan_generated_at) {
    const gen = await generatePlanCore(admin, now, opts.rng, { allowDefaultWindow: true });
    // any refusal (phase not arrival, a row released, or leftover assignments from an old-style start): a game
    // without a plan would give nobody missions, so the phase does not change.
    if (gen.error) throw new Error(PLAN_NOT_GENERATED);
  }
  await addMissingGuests(admin, now, opts.rng);

  const up = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
  if (up.error) throw new Error(up.error.message);
  const assignments = await releaseDuePlan(admin, opts.now);

  const players = await countOf(
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null)
      .not("checked_in_at", "is", null),
  );
  const groups = await countOf(admin.from("groups").select("id", { count: "exact", head: true }));
  return { players, groups, assignments };
}

/**
 * A guest created or arriving after the plan was generated: added to the plan (team plus
 * individual rows, any phase; nothing when no plan exists or for non-guests). Never assigns
 * directly: in the missions phase it runs the engine, so their due or waiting rows fire now.
 */
export async function assignLateJoiner(
  admin: SupabaseClient,
  userId: string,
  opts: Opts = {},
): Promise<void> {
  await addGuestToPlanCore(admin, userId, opts.now ?? new Date(), opts.rng);
  const s = await admin.from("event_settings").select("phase").eq("id", 1).single();
  if (s.error) throw new Error(s.error.message);
  if ((s.data as { phase: string }).phase === "missions") await releaseDuePlan(admin, opts.now);
}

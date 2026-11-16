import type { SupabaseClient } from "@supabase/supabase-js";
import { addGuestToPlanCore, generatePlanCore } from "@/lib/plan/manage";
import type { Rng } from "./assign";

type Opts = { now?: Date; rng?: Rng };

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
 * Starts the game. Generates the plan first when none exists (default window if unset), then
 * flips the phase to missions and runs the engine once so past-due rows fire at once.
 * Creates no assignment by itself: `assignments` is what that engine run released.
 * Idempotent.
 */
export async function startMissionsPhase(
  admin: SupabaseClient,
  opts: Opts = {},
): Promise<{ players: number; groups: number; assignments: number }> {
  const now = opts.now ?? new Date();
  const s = await admin.from("event_settings").select("plan_generated_at").eq("id", 1).single();
  if (s.error) throw new Error(s.error.message);
  if (!(s.data as { plan_generated_at: string | null }).plan_generated_at) {
    const gen = await generatePlanCore(admin, now, opts.rng);
    // not_allowed (phase not arrival, or leftover assignments from an old-style start):
    // start without a new plan rather than blocking the game.
    if (gen.error) console.warn("startMissionsPhase: plan not generated:", gen.error);
  }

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

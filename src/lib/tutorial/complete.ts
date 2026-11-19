import type { SupabaseClient } from "@supabase/supabase-js";

/** Marks the tutorial done for `userId`; keeps the first timestamp if already set. */
export async function completeTutorialCore(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ ok: boolean }> {
  const { error } = await supabase
    .from("profiles")
    .update({ tutorial_done_at: new Date().toISOString() })
    .eq("id", userId)
    .is("tutorial_done_at", null);
  return { ok: !error };
}

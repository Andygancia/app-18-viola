import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Moves a guest to another team. Allowed only in the arrival phase, to an existing group,
 * for an eligible guest (role guest, not host, not disabled). group_members.user_id is the
 * primary key, so an upsert leaves exactly one membership even when retried.
 */
export async function moveGuestToGroupCore(
  admin: SupabaseClient,
  userId: string,
  groupId: number,
): Promise<{ error: "not_allowed" | "not_found" | null }> {
  const { data: s, error: sErr } = await admin.from("event_settings").select("phase").eq("id", 1).single();
  if (sErr) throw new Error(sErr.message);
  if (s.phase !== "arrival") return { error: "not_allowed" };

  const { data: g, error: gErr } = await admin.from("groups").select("id").eq("id", groupId).maybeSingle();
  if (gErr) throw new Error(gErr.message);
  if (!g) return { error: "not_found" };

  const { data: p, error: pErr } = await admin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null)
    .maybeSingle();
  if (pErr) throw new Error(pErr.message);
  if (!p) return { error: "not_found" };

  const { error } = await admin.from("group_members").upsert({ user_id: userId, group_id: groupId }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  return { error: null };
}

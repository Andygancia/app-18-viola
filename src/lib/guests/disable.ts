import type { SupabaseClient } from "@supabase/supabase-js";

/** Ban length used for "disabled": about 100 years. */
const BAN_FOREVER = "876000h";

export type DisableError = "cannot_disable_host" | "not_found";

/**
 * Disables or re-enables a non-host account: a Supabase Auth ban blocks new sign-ins,
 * and `disabled_at` lets the proxy end sessions that are already open.
 * Profile, points, proofs and missions are left untouched.
 */
export async function setUserDisabledCore(
  admin: SupabaseClient,
  id: string,
  disabled: boolean,
): Promise<{ ok: true } | { ok: false; error: DisableError }> {
  const { data: profile, error: pErr } = await admin
    .from("profiles")
    .select("id, is_host")
    .eq("id", id)
    .maybeSingle();
  if (pErr) throw new Error(pErr.message);
  if (!profile) return { ok: false, error: "not_found" };
  if (profile.is_host) return { ok: false, error: "cannot_disable_host" };

  const { error: banErr } = await admin.auth.admin.updateUserById(id, {
    ban_duration: disabled ? BAN_FOREVER : "none",
  });
  if (banErr) throw new Error(banErr.message);

  const { error: upErr } = await admin
    .from("profiles")
    .update({ disabled_at: disabled ? new Date().toISOString() : null })
    .eq("id", id);
  if (upErr) throw new Error(upErr.message);
  return { ok: true };
}

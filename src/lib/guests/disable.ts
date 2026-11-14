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

  // Disable: flag first, so a failed ban still shows as disabled and the proxy blocks it.
  // Enable: unban first, so a failed unban leaves the account visibly disabled.
  if (disabled) {
    await setDisabledAt(admin, id, new Date().toISOString());
    await setBan(admin, id, BAN_FOREVER);
  } else {
    await setBan(admin, id, "none");
    await setDisabledAt(admin, id, null);
  }
  return { ok: true };
}

async function setBan(admin: SupabaseClient, id: string, duration: string): Promise<void> {
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: duration });
  if (error) throw new Error(error.message);
}

async function setDisabledAt(admin: SupabaseClient, id: string, value: string | null): Promise<void> {
  const { error } = await admin.from("profiles").update({ disabled_at: value }).eq("id", id);
  if (error) throw new Error(error.message);
}

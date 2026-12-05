import type { SupabaseClient } from "@supabase/supabase-js";
import { rawLockState, type LockState } from "./lockout";

/** Lock state of each login name (names without a row are "open"). One query for the whole list. */
export async function loginLockStates(
  admin: SupabaseClient,
  loginNames: string[],
): Promise<Map<string, LockState>> {
  const states = new Map<string, LockState>();
  if (loginNames.length === 0) return states;
  const { data, error } = await admin
    .from("login_attempts")
    .select("login_name, failures, locked_until")
    .in("login_name", loginNames);
  if (error) throw new Error(error.message);
  const now = Date.now();
  for (const name of loginNames) states.set(name, "open");
  for (const row of (data ?? []) as { login_name: string; failures: number; locked_until: string | null }[]) {
    states.set(row.login_name, rawLockState(row, now));
  }
  return states;
}

/** Clears the login lock (and failure count) of a profile. */
export async function unlockLoginCore(admin: SupabaseClient, userId: string): Promise<void> {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("login_name")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!profile) return;
  const { error: delErr } = await admin.from("login_attempts").delete().eq("login_name", profile.login_name);
  if (delErr) throw new Error(delErr.message);
}

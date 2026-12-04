import type { SupabaseClient } from "@supabase/supabase-js";
import { pinToPassword, usernameToEmail, validateHostCode } from "./credentials";
import { lockState } from "./lockout";
import type { SignInFn } from "./login";

export type HostCodeError = "not_host" | "wrong_code" | "invalid_code" | "locked";

/**
 * A host replaces their login code (4-digit PIN or older 8-digit code) with a new 8-digit one.
 * The current code is verified through `signIn` (a throwaway client, never the cookie session).
 * The host's guest_pins row is removed: the code is only ever stored as the auth password hash.
 */
export async function changeHostCodeCore(
  admin: SupabaseClient,
  signIn: SignInFn,
  userId: string,
  current: string,
  next: string,
): Promise<{ ok: true } | { ok: false; error: HostCodeError }> {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("username, login_name, is_host")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!profile?.is_host) return { ok: false, error: "not_host" };
  if (!validateHostCode(next)) return { ok: false, error: "invalid_code" };

  const username = profile.username as string;
  const loginName = profile.login_name as string;

  // Failed current-code checks count like logins (same lockout); the attempt is counted first.
  const { data: rows, error: attErr } = await admin.rpc("register_login_attempt", {
    p_login_name: loginName,
  });
  const attempt = Array.isArray(rows) ? rows[0] : rows;
  if (attErr || !attempt) throw new Error(attErr?.message ?? "register_login_attempt_failed");
  if (lockState(attempt, Date.now()) !== "open") return { ok: false, error: "locked" };

  const check = await signIn(usernameToEmail(username), pinToPassword(current, username));
  if (check.error) return { ok: false, error: "wrong_code" };
  const { error: clrErr } = await admin.from("login_attempts").delete().eq("login_name", loginName);
  if (clrErr) console.error("login_attempts cleanup failed", clrErr);

  // Plaintext PIN goes first: it must never outlive a failed run (login never reads guest_pins).
  const { error: delErr } = await admin.from("guest_pins").delete().eq("user_id", userId);
  if (delErr) throw new Error(delErr.message);
  const { error: pwErr } = await admin.auth.admin.updateUserById(userId, {
    password: pinToPassword(next, username),
  });
  if (pwErr) throw new Error(pwErr.message);
  const { error: upErr } = await admin
    .from("profiles")
    .update({ host_code_set_at: new Date().toISOString() })
    .eq("id", userId);
  if (upErr) throw new Error(upErr.message);
  return { ok: true };
}

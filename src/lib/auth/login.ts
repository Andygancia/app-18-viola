import type { SupabaseClient } from "@supabase/supabase-js";
import { assignLateJoiner } from "../missions/phase";
import { pinToPassword, usernameToEmail, validateLoginCode } from "./credentials";
import { lockState } from "./lockout";
import { normalizeName } from "./name";
import { isRateLimitError } from "./rate-limit";

export type LoginError = "invalid_credentials" | "locked" | "blocked" | "rate_limited" | "disabled";

export type SignInFn = (
  email: string,
  password: string,
) => Promise<{ error: unknown | null }>;

async function clearAttempts(admin: SupabaseClient, loginName: string): Promise<void> {
  const { error } = await admin.from("login_attempts").delete().eq("login_name", loginName);
  if (error) console.error("login_attempts cleanup failed", error);
}

export async function loginWithNameCore(
  admin: SupabaseClient,
  signIn: SignInFn,
  input: { name: string; pin: string },
): Promise<{ ok: true; userId: string } | { ok: false; error: LoginError }> {
  const loginName = normalizeName(input.name);
  if (!loginName) return { ok: false, error: "invalid_credentials" };

  // Count the attempt atomically before checking the PIN; fail closed on any error.
  const { data: rows, error: attemptErr } = await admin.rpc("register_login_attempt", {
    p_login_name: loginName,
  });
  const attempt = Array.isArray(rows) ? rows[0] : rows;
  if (attemptErr || !attempt) {
    console.error("register_login_attempt failed", attemptErr);
    return { ok: false, error: "invalid_credentials" };
  }
  const state = lockState(attempt, Date.now());
  if (state === "blocked") return { ok: false, error: "blocked" };
  if (state === "locked") return { ok: false, error: "locked" };
  if (!validateLoginCode(input.pin)) return { ok: false, error: "invalid_credentials" };

  const { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("id, username, checked_in_at, is_host, role, disabled_at")
    .eq("login_name", loginName)
    .maybeSingle();
  if (profileErr) {
    console.error("profile lookup failed", profileErr);
    return { ok: false, error: "invalid_credentials" };
  }

  // Unknown names are still counted above, but never reach Supabase.
  if (!profile) return { ok: false, error: "invalid_credentials" };

  // The Auth ban makes the PIN unverifiable, so a disabled name is reported before the PIN
  // check. Drop the attempt like a successful login does: the lockout counter stays clean.
  if (profile.disabled_at) {
    await clearAttempts(admin, loginName);
    return { ok: false, error: "disabled" };
  }

  const email = usernameToEmail(profile.username);
  const { error } = await signIn(email, pinToPassword(input.pin, profile.username));
  if (error) {
    if (isRateLimitError(error as { status?: number; code?: string })) {
      return { ok: false, error: "rate_limited" };
    }
    return { ok: false, error: "invalid_credentials" };
  }
  await clearAttempts(admin, loginName);

  // Access users are never checked in and never get missions.
  const isGuestRole = profile.role === "guest";
  if (isGuestRole && !profile.checked_in_at) {
    const { error: ciErr } = await admin
      .from("profiles")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("id", profile.id)
      .is("checked_in_at", null);
    if (ciErr) console.error("check-in failed", ciErr);
  }
  if (isGuestRole && !profile.is_host) {
    // Idempotent: joins the plan if missing, then the engine fires their due/waiting rows.
    try {
      const { data: settings } = await admin
        .from("event_settings")
        .select("phase")
        .eq("id", 1)
        .maybeSingle();
      if (settings?.phase === "missions") await assignLateJoiner(admin, profile.id);
    } catch (e) {
      console.error("assignLateJoiner failed", e);
    }
  }
  return { ok: true, userId: profile.id };
}

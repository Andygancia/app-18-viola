import type { SupabaseClient } from "@supabase/supabase-js";
import { assignLateJoiner } from "../missions/phase";
import { pinToPassword, usernameToEmail } from "./credentials";
import { normalizeName } from "./name";
import { isRateLimitError } from "./rate-limit";

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 5;

export type LoginError = "invalid_credentials" | "locked" | "rate_limited";

export type SignInFn = (
  email: string,
  password: string,
) => Promise<{ error: unknown | null }>;

export async function loginWithNameCore(
  admin: SupabaseClient,
  signIn: SignInFn,
  input: { name: string; pin: string },
): Promise<{ ok: true; userId: string } | { ok: false; error: LoginError }> {
  const loginName = normalizeName(input.name);
  if (!loginName) return { ok: false, error: "invalid_credentials" };

  const { data: attempt } = await admin
    .from("login_attempts")
    .select("failures, locked_until")
    .eq("login_name", loginName)
    .maybeSingle();
  if (attempt?.locked_until && new Date(attempt.locked_until).getTime() > Date.now()) {
    return { ok: false, error: "locked" };
  }
  // An expired lock starts a fresh round of attempts.
  const previousFailures = attempt?.locked_until ? 0 : (attempt?.failures ?? 0);

  async function recordFailure() {
    const failures = previousFailures + 1;
    await admin.from("login_attempts").upsert({
      login_name: loginName,
      failures,
      locked_until:
        failures >= MAX_FAILURES
          ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString()
          : null,
    });
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id, username, checked_in_at")
    .eq("login_name", loginName)
    .maybeSingle();
  if (!profile) {
    await recordFailure();
    return { ok: false, error: "invalid_credentials" };
  }

  const { error } = await signIn(usernameToEmail(profile.username), pinToPassword(input.pin));
  if (error) {
    if (isRateLimitError(error as { status?: number; code?: string })) {
      return { ok: false, error: "rate_limited" };
    }
    await recordFailure();
    return { ok: false, error: "invalid_credentials" };
  }

  await admin.from("login_attempts").delete().eq("login_name", loginName);

  if (!profile.checked_in_at) {
    const { data: claimed } = await admin
      .from("profiles")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("id", profile.id)
      .is("checked_in_at", null)
      .select("id");
    if (claimed && claimed.length > 0) {
      const { data: settings } = await admin
        .from("event_settings")
        .select("phase")
        .eq("id", 1)
        .maybeSingle();
      if (settings?.phase === "missions") {
        try {
          await assignLateJoiner(admin, profile.id);
        } catch (e) {
          console.error("assignLateJoiner failed", e);
        }
      }
    }
  }
  return { ok: true, userId: profile.id };
}

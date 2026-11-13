import type { SupabaseClient } from "@supabase/supabase-js";
import { assignLateJoiner } from "../missions/phase";
import {
  normalizeUsername,
  usernameToEmail,
  validatePin,
} from "./credentials";

export type RegisterError =
  | "invalid_code"
  | "invalid_username"
  | "invalid_pin"
  | "invalid_name"
  | "username_taken"
  | "unknown";

export type RegisterInput = {
  code: string;
  displayName: string;
  username: string;
  pin: string;
};

export type RegisterResult =
  | { ok: true; userId: string }
  | { ok: false; error: RegisterError };

// Creates the auth user and the profile. No cookies, no redirect: the
// "use server" wrapper in src/app/join/actions.ts handles those.
export async function registerGuestCore(
  admin: SupabaseClient,
  input: RegisterInput,
): Promise<RegisterResult> {
  const username = normalizeUsername(input.username);
  if (!username) return { ok: false, error: "invalid_username" };
  if (!validatePin(input.pin)) return { ok: false, error: "invalid_pin" };
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > 40) {
    return { ok: false, error: "invalid_name" };
  }

  const { data: settings, error: settingsError } = await admin
    .from("event_settings")
    .select("join_code, phase")
    .eq("id", 1)
    .maybeSingle();
  if (settingsError) return { ok: false, error: "unknown" };
  if (!settings || !input.code || input.code !== settings.join_code) {
    return { ok: false, error: "invalid_code" };
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: usernameToEmail(username),
      password: input.pin,
      email_confirm: true,
    });
  if (createError || !created.user) {
    const taken =
      createError?.code === "email_exists" ||
      createError?.status === 422 ||
      /already/i.test(createError?.message ?? "");
    return { ok: false, error: taken ? "username_taken" : "unknown" };
  }
  const userId = created.user.id;

  const { error: profileError } = await admin.from("profiles").insert({
    id: userId,
    username,
    display_name: displayName,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(userId);
    return {
      ok: false,
      error: profileError.code === "23505" ? "username_taken" : "unknown",
    };
  }

  if (settings.phase === "missions") {
    // Registration must succeed even if this fails: re-running "start missions" fixes it.
    try {
      await assignLateJoiner(admin, userId);
    } catch (e) {
      console.error("assignLateJoiner failed", e);
    }
  }

  return { ok: true, userId };
}

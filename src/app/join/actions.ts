"use server";

import { redirect } from "next/navigation";
import { usernameToEmail, normalizeUsername } from "@/lib/auth/credentials";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { registerGuestCore, type RegisterError } from "@/lib/auth/register";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type FormState = {
  error: string | null;
  // Re-fills the (non-secret) fields: React resets uncontrolled forms after an action.
  values?: { displayName?: string; username?: string };
};

export async function registerGuest(
  input: { code: string; displayName: string; username: string; pin: string },
): Promise<{ ok: true } | { ok: false; error: RegisterError }> {
  const admin = createAdminClient();
  const res = await registerGuestCore(admin, input);
  if (!res.ok) return res;

  // Task 6: if phase === 'missions' call assignLateJoiner(admin, userId)

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(normalizeUsername(input.username)!),
    password: input.pin,
  });
  if (error) return { ok: false, error: "unknown" };
  return { ok: true };
}

export async function registerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const displayName = String(formData.get("displayName") ?? "");
  const username = String(formData.get("username") ?? "");
  const res = await registerGuest({
    code: String(formData.get("code") ?? ""),
    displayName,
    username,
    pin: String(formData.get("pin") ?? ""),
  });
  if (!res.ok) {
    return { error: AUTH_MESSAGES[res.error], values: { displayName, username } };
  }
  redirect("/home");
}

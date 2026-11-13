"use server";

import { redirect } from "next/navigation";
import { postLoginPath } from "@/lib/auth/destination";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import {
  registerOrLogin,
  type RegisterError,
  type RegisterInput,
} from "@/lib/auth/register";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type FormState = {
  error: string | null;
  // Shows the "Accedi" link under the error (username taken / account created).
  showLogin?: boolean;
  // Re-fills the (non-secret) fields: React resets uncontrolled forms after an action.
  values?: { displayName?: string; username?: string };
};

export async function registerGuest(
  input: RegisterInput,
): Promise<{ ok: true } | { ok: false; error: RegisterError }> {
  const admin = createAdminClient();
  const supabase = await createClient();
  const res = await registerOrLogin(
    admin,
    async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error };
    },
    input,
  );
  if (!res.ok) return res;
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
    return {
      error: AUTH_MESSAGES[res.error],
      showLogin: res.error === "username_taken" || res.error === "created_login_failed",
      values: { displayName, username },
    };
  }
  redirect(await postLoginPath(await createClient()));
}

"use server";

import { redirect } from "next/navigation";
import { postLoginPath } from "@/lib/auth/destination";
import { loginWithNameCore } from "@/lib/auth/login";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import type { FormState } from "@/lib/client/safe-action";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function loginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = String(formData.get("name") ?? "");
  const supabase = await createClient();
  const res = await loginWithNameCore(
    createAdminClient(),
    async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error };
    },
    { name, pin: String(formData.get("pin") ?? "") },
  );
  if (!res.ok) return { error: AUTH_MESSAGES[res.error], values: { name } };
  // The form shows "ACCESSO CONSENTITO" before navigating, so return the destination.
  return { error: null, redirectTo: await postLoginPath(supabase) };
}

/** Signs the current user out and goes back to the login page. */
export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

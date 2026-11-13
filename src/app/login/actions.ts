"use server";

import { redirect } from "next/navigation";
import {
  normalizeUsername,
  usernameToEmail,
  validatePin,
} from "@/lib/auth/credentials";
import { postLoginPath } from "@/lib/auth/destination";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isRateLimitError } from "@/lib/auth/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "../join/actions";

export async function loginGuest(input: {
  username: string;
  pin: string;
}): Promise<{ ok: true } | { ok: false; error: "invalid_credentials" | "rate_limited" }> {
  const username = normalizeUsername(input.username);
  if (!username || !validatePin(input.pin)) {
    return { ok: false, error: "invalid_credentials" };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(username),
    password: input.pin,
  });
  if (error) {
    return {
      ok: false,
      error: isRateLimitError(error) ? "rate_limited" : "invalid_credentials",
    };
  }
  return { ok: true };
}

export async function loginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const username = String(formData.get("username") ?? "");
  const res = await loginGuest({
    username,
    pin: String(formData.get("pin") ?? ""),
  });
  if (!res.ok) return { error: AUTH_MESSAGES[res.error], values: { username } };
  redirect(await postLoginPath(await createClient()));
}

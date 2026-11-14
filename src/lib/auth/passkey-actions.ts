"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  CHALLENGE_TTL_MS,
  finishPasskeyLoginCore,
  finishPasskeyRegistrationCore,
  getWebAuthnConfig,
  purgeExpiredChallenges,
  type PasskeyError,
} from "./passkey";
import { postLoginPath, type PostLoginPath } from "./destination";
import { SessionError } from "./rate-limit";
import { createSessionForUser } from "./session";

const COOKIE = "wa_challenge";

async function storeChallenge(
  kind: "register" | "login",
  challenge: string,
  userId: string | null,
) {
  const admin = createAdminClient();
  await purgeExpiredChallenges(admin);
  const { data, error } = await admin
    .from("webauthn_challenges")
    .insert({
      kind,
      challenge,
      user_id: userId,
      expires_at: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) throw new Error("Could not store challenge");
  (await cookies()).set(COOKIE, data.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: CHALLENGE_TTL_MS / 1000,
    path: "/",
  });
}

async function takeChallengeId(): Promise<string | null> {
  const store = await cookies();
  const id = store.get(COOKIE)?.value ?? null;
  if (id) store.delete(COOKIE);
  return id;
}

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not authenticated");
  return { supabase, user: data.user };
}

export async function startPasskeyRegistration(): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const { supabase, user } = await requireUser();
  const cfg = getWebAuthnConfig();
  const [{ data: profile }, { data: existing }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).single(),
    supabase.from("passkeys").select("id, transports"),
  ]);
  if (!profile) throw new Error("Profile not found");

  const options = await generateRegistrationOptions({
    rpName: cfg.rpName,
    rpID: cfg.rpID,
    userName: profile.display_name,
    userDisplayName: profile.display_name,
    userID: new TextEncoder().encode(user.id),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "required",
      userVerification: "required",
    },
    excludeCredentials: (existing ?? []).map((p) => ({
      id: p.id,
      transports: p.transports ?? undefined,
    })),
  });
  await storeChallenge("register", options.challenge, user.id);
  return options;
}

export async function finishPasskeyRegistration(
  response: RegistrationResponseJSON,
): Promise<{ ok: true } | { ok: false; error: PasskeyError }> {
  const { user } = await requireUser();
  const challengeId = await takeChallengeId();
  if (!challengeId) return { ok: false, error: "expired" };
  return finishPasskeyRegistrationCore(
    createAdminClient(),
    user.id,
    challengeId,
    response,
    verifyRegistrationResponse,
  );
}

export async function startPasskeyLogin(): Promise<
  | { ok: true; options: PublicKeyCredentialRequestOptionsJSON }
  | { ok: false; error: PasskeyError }
> {
  try {
    const cfg = getWebAuthnConfig();
    const options = await generateAuthenticationOptions({
      rpID: cfg.rpID,
      allowCredentials: [],
      userVerification: "required",
    });
    await storeChallenge("login", options.challenge, null);
    return { ok: true, options };
  } catch (e) {
    console.error("startPasskeyLogin failed", e);
    return { ok: false, error: "verification_failed" };
  }
}

export async function finishPasskeyLogin(
  response: AuthenticationResponseJSON,
): Promise<{ ok: true } | { ok: false; error: PasskeyError }> {
  const challengeId = await takeChallengeId();
  if (!challengeId) return { ok: false, error: "expired" };
  let destination: PostLoginPath = "/home";
  try {
    const admin = createAdminClient();
    const res = await finishPasskeyLoginCore(admin, challengeId, response, verifyAuthenticationResponse);
    if (!res.ok) return res;
    const supabase = await createClient();
    await createSessionForUser(admin, supabase, res.userId);
    destination = await postLoginPath(supabase);
  } catch (e) {
    console.error("finishPasskeyLogin failed", e);
    if (e instanceof SessionError && e.rateLimited) return { ok: false, error: "rate_limited" };
    return { ok: false, error: "verification_failed" };
  }
  redirect(destination);
}

export async function removeMyPasskeys(): Promise<{ ok: boolean }> {
  try {
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("passkeys").delete().eq("user_id", user.id);
    if (error) throw error;
    return { ok: true };
  } catch (e) {
    console.error("removeMyPasskeys failed", e);
    return { ok: false };
  }
}

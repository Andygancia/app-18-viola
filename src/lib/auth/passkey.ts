import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export type PasskeyError =
  | "expired"
  | "unknown_passkey"
  | "verification_failed"
  | "rate_limited"
  | "disabled";
export type VerifyLogin = typeof verifyAuthenticationResponse;
export type VerifyRegistration = typeof verifyRegistrationResponse;

export type WebAuthnConfig = { rpID: string; origin: string; rpName: string };

/** Read lazily so a build without these variables still succeeds. */
export function getWebAuthnConfig(): WebAuthnConfig {
  const rpID = process.env.WEBAUTHN_RP_ID;
  const origin = process.env.WEBAUTHN_ORIGIN;
  if (!rpID || !origin) {
    throw new Error("Missing WEBAUTHN_RP_ID or WEBAUTHN_ORIGIN environment variable");
  }
  return { rpID, origin, rpName: process.env.WEBAUTHN_RP_NAME || "Festa" };
}

/** Whether passkeys can be offered at all (server-side env check). */
export function isPasskeyConfigured(): boolean {
  return !!process.env.WEBAUTHN_RP_ID && !!process.env.WEBAUTHN_ORIGIN;
}

export function isChallengeValid(expiresAt: Date, now: Date): boolean {
  return now.getTime() < expiresAt.getTime();
}

/** Removes expired rows so the unauthenticated login start cannot grow the table forever. */
export async function purgeExpiredChallenges(admin: SupabaseClient): Promise<void> {
  await admin.from("webauthn_challenges").delete().lt("expires_at", new Date().toISOString());
}

/** Atomically reads and deletes the challenge: it can be used only once. */
export async function consumeChallenge(
  admin: SupabaseClient,
  id: string,
  kind: "register" | "login",
): Promise<{ challenge: string; userId: string | null } | null> {
  const { data, error } = await admin
    .from("webauthn_challenges")
    .delete()
    .eq("id", id)
    .eq("kind", kind)
    .select("challenge, user_id, expires_at");
  if (error || !data || data.length === 0) return null;
  const row = data[0];
  if (!isChallengeValid(new Date(row.expires_at), new Date())) return null;
  return { challenge: row.challenge, userId: row.user_id ?? null };
}

export async function finishPasskeyLoginCore(
  admin: SupabaseClient,
  challengeId: string,
  response: AuthenticationResponseJSON,
  verify: VerifyLogin,
  config?: WebAuthnConfig,
): Promise<{ ok: true; userId: string } | { ok: false; error: PasskeyError }> {
  const challenge = await consumeChallenge(admin, challengeId, "login");
  if (!challenge) return { ok: false, error: "expired" };

  const { data: passkey } = await admin
    .from("passkeys")
    .select("id, user_id, public_key, counter, transports")
    .eq("id", response.id)
    .maybeSingle();
  if (!passkey) return { ok: false, error: "unknown_passkey" };

  const cfg = config ?? getWebAuthnConfig();
  let result;
  try {
    result = await verify({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: cfg.origin,
      expectedRPID: cfg.rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: isoBase64URL.toBuffer(passkey.public_key),
        counter: Number(passkey.counter),
        transports: passkey.transports ?? undefined,
      },
    });
  } catch {
    return { ok: false, error: "verification_failed" };
  }
  if (!result.verified) return { ok: false, error: "verification_failed" };

  const { data: owner, error: ownerErr } = await admin
    .from("profiles")
    .select("disabled_at, login_name")
    .eq("id", passkey.user_id)
    .maybeSingle();
  if (ownerErr || !owner) return { ok: false, error: "verification_failed" };
  if (owner.disabled_at) return { ok: false, error: "disabled" };

  // A passkey login proves who they are: clear any PIN lock. Never fail the login on cleanup.
  const { error: clearErr } = await admin.from("login_attempts").delete().eq("login_name", owner.login_name);
  if (clearErr) console.error("login_attempts cleanup failed", clearErr);

  await admin
    .from("passkeys")
    .update({
      counter: result.authenticationInfo.newCounter,
      last_used_at: new Date().toISOString(),
    })
    .eq("id", passkey.id);
  return { ok: true, userId: passkey.user_id };
}

export async function finishPasskeyRegistrationCore(
  admin: SupabaseClient,
  userId: string,
  challengeId: string,
  response: RegistrationResponseJSON,
  verify: VerifyRegistration,
  config?: WebAuthnConfig,
): Promise<{ ok: true } | { ok: false; error: PasskeyError }> {
  const challenge = await consumeChallenge(admin, challengeId, "register");
  if (!challenge || challenge.userId !== userId) return { ok: false, error: "expired" };

  const cfg = config ?? getWebAuthnConfig();
  let result;
  try {
    result = await verify({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: cfg.origin,
      expectedRPID: cfg.rpID,
      requireUserVerification: true,
    });
  } catch {
    return { ok: false, error: "verification_failed" };
  }
  if (!result.verified || !result.registrationInfo) {
    return { ok: false, error: "verification_failed" };
  }

  const { credential } = result.registrationInfo;
  const { error } = await admin.from("passkeys").insert({
    id: credential.id,
    user_id: userId,
    public_key: isoBase64URL.fromBuffer(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports ?? null,
  });
  if (error) return { ok: false, error: "verification_failed" };
  return { ok: true };
}

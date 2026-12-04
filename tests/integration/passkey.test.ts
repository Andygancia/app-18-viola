import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
  consumeChallenge,
  purgeExpiredChallenges,
  finishPasskeyLoginCore,
  finishPasskeyRegistrationCore,
  type VerifyLogin,
  type VerifyRegistration,
} from "@/lib/auth/passkey";
import { createSessionForUser } from "@/lib/auth/session";
import { admin, createGuest, resetDb } from "./helpers";

const cfg = { rpID: "localhost", origin: "http://localhost:3000", rpName: "Festa" };
const future = () => new Date(Date.now() + 5 * 60 * 1000).toISOString();
const past = () => new Date(Date.now() - 1000).toISOString();

async function addChallenge(kind: "login" | "register", expiresAt: string, userId: string | null = null) {
  const { data, error } = await admin
    .from("webauthn_challenges")
    .insert({ kind, challenge: "chal", expires_at: expiresAt, user_id: userId })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

const loginResponse = (id: string) => ({ id }) as unknown as AuthenticationResponseJSON;
const regResponse = { id: "cred-new" } as unknown as RegistrationResponseJSON;

async function addPasskey(userId: string, id: string) {
  const { error } = await admin
    .from("passkeys")
    .insert({ id, user_id: userId, public_key: "AQID", counter: 1 });
  if (error) throw error;
}

describe("passkeys", () => {
  beforeEach(resetDb);

  it("challenge is single use", async () => {
    const id = await addChallenge("login", future());
    expect(await consumeChallenge(admin, id, "login")).toEqual({ challenge: "chal", userId: null });
    expect(await consumeChallenge(admin, id, "login")).toBeNull();
  });

  it("expired challenge is rejected", async () => {
    const a = await createGuest("anna");
    await addPasskey(a.id, "cred-a");
    const id = await addChallenge("login", past());
    const verify = vi.fn();
    const res = await finishPasskeyLoginCore(admin, id, loginResponse("cred-a"), verify as unknown as VerifyLogin, cfg);
    expect(res).toEqual({ ok: false, error: "expired" });
    expect(verify).not.toHaveBeenCalled();
  });

  it("unknown credential is rejected", async () => {
    const id = await addChallenge("login", future());
    const verify = vi.fn();
    const res = await finishPasskeyLoginCore(admin, id, loginResponse("nope"), verify as unknown as VerifyLogin, cfg);
    expect(res).toEqual({ ok: false, error: "unknown_passkey" });
    expect(verify).not.toHaveBeenCalled();
  });

  it("failed verification is rejected", async () => {
    const a = await createGuest("anna");
    await addPasskey(a.id, "cred-a");
    const id = await addChallenge("login", future());
    const verify = vi.fn().mockResolvedValue({ verified: false });
    const res = await finishPasskeyLoginCore(admin, id, loginResponse("cred-a"), verify as unknown as VerifyLogin, cfg);
    expect(res).toEqual({ ok: false, error: "verification_failed" });
    const { data } = await admin.from("passkeys").select("counter").eq("id", "cred-a").single();
    expect(Number(data!.counter)).toBe(1);
  });

  it("successful login returns owner and updates counter", async () => {
    const a = await createGuest("anna");
    await addPasskey(a.id, "cred-a");
    const id = await addChallenge("login", future());
    const verify = vi.fn().mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 7 } });
    const res = await finishPasskeyLoginCore(admin, id, loginResponse("cred-a"), verify as unknown as VerifyLogin, cfg);
    expect(res).toEqual({ ok: true, userId: a.id });
    const { data } = await admin.from("passkeys").select("counter, last_used_at").eq("id", "cred-a").single();
    expect(Number(data!.counter)).toBe(7);
    expect(data!.last_used_at).not.toBeNull();
  });

  it("passkey login clears the lock", async () => {
    const a = await createGuest("anna");
    await addPasskey(a.id, "cred-a");
    const { error } = await admin
      .from("login_attempts")
      .insert({ login_name: "anna", failures: 20, locked_until: "infinity" });
    if (error) throw error;
    const id = await addChallenge("login", future());
    const verify = vi.fn().mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 2 } });
    const res = await finishPasskeyLoginCore(admin, id, loginResponse("cred-a"), verify as unknown as VerifyLogin, cfg);
    expect(res).toEqual({ ok: true, userId: a.id });
    const { data } = await admin.from("login_attempts").select("login_name").eq("login_name", "anna");
    expect(data).toEqual([]);
  });

  it("registration stores passkey for user", async () => {
    const a = await createGuest("anna");
    const id = await addChallenge("register", future(), a.id);
    const verify = vi.fn().mockResolvedValue({
      verified: true,
      registrationInfo: {
        credential: {
          id: "cred-new",
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
          transports: ["internal"],
        },
      },
    });
    const res = await finishPasskeyRegistrationCore(admin, a.id, id, regResponse, verify as unknown as VerifyRegistration, cfg);
    expect(res).toEqual({ ok: true });
    const { data } = await admin.from("passkeys").select("*").eq("id", "cred-new").single();
    expect(data!.user_id).toBe(a.id);
    expect(data!.public_key).toBe("AQID");
    expect(data!.transports).toEqual(["internal"]);
  });

  it("registration challenge of another user is rejected", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const id = await addChallenge("register", future(), b.id);
    const verify = vi.fn();
    const res = await finishPasskeyRegistrationCore(admin, a.id, id, regResponse, verify as unknown as VerifyRegistration, cfg);
    expect(res).toEqual({ ok: false, error: "expired" });
    expect(verify).not.toHaveBeenCalled();
  });

  it("purgeExpiredChallenges removes only expired rows", async () => {
    await addChallenge("login", past());
    const keep = await addChallenge("login", future());
    await purgeExpiredChallenges(admin);
    const { data } = await admin.from("webauthn_challenges").select("id");
    expect(data!.map((r) => r.id)).toEqual([keep]);
  });

  it("login with a register-kind challenge is rejected", async () => {
    const a = await createGuest("anna");
    await addPasskey(a.id, "cred-a");
    const id = await addChallenge("register", future(), a.id);
    const verify = vi.fn();
    const res = await finishPasskeyLoginCore(admin, id, loginResponse("cred-a"), verify as unknown as VerifyLogin, cfg);
    expect(res).toEqual({ ok: false, error: "expired" });
    expect(verify).not.toHaveBeenCalled();
  });

  it("session is created for the passkey owner", async () => {
    const a = await createGuest("anna");
    await createGuest("bruno");
    const anon = createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await createSessionForUser(admin, anon, a.id);
    const { data } = await anon.auth.getUser();
    expect(data.user?.id).toBe(a.id);
  });

  it("guest cannot read other guests passkeys", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    await addPasskey(a.id, "cred-a");
    const { data } = await b.client.from("passkeys").select("id");
    expect(data).toEqual([]);
    const { error } = await b.client
      .from("passkeys")
      .insert({ id: "evil", user_id: b.id, public_key: "AQID" });
    expect(error).not.toBeNull();
  });
});

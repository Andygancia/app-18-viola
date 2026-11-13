import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/credentials";
import { registerGuestCore, registerOrLogin, type SignInFn } from "@/lib/auth/register";
import { admin, resetDb } from "./helpers";

const base = {
  code: "FESTA2026",
  displayName: "Marco Rossi",
  username: "marco",
  pin: "123456",
};

describe("registerGuestCore", () => {
  beforeEach(resetDb);

  it("wrong join code is rejected", async () => {
    const res = await registerGuestCore(admin, { ...base, code: "SBAGLIATO" });
    expect(res).toEqual({ ok: false, error: "invalid_code" });
    const { count } = await admin
      .from("profiles")
      .select("*", { count: "exact", head: true });
    expect(count).toBe(0);
  });

  it("register creates checked-in profile", async () => {
    const res = await registerGuestCore(admin, base);
    expect(res.ok).toBe(true);
    const { data } = await admin
      .from("profiles")
      .select("*")
      .eq("username", "marco")
      .single();
    expect(data?.checked_in_at).not.toBeNull();
    expect(data?.display_name).toBe("Marco Rossi");
  });

  it("duplicate username is rejected without orphan auth user", async () => {
    await registerGuestCore(admin, base);
    const res = await registerGuestCore(admin, base);
    expect(res).toEqual({ ok: false, error: "username_taken" });
    const { data } = await admin.auth.admin.listUsers();
    const email = usernameToEmail("marco");
    expect(data.users.filter((u) => u.email === email)).toHaveLength(1);
  });

  it("login after register returns same profile", async () => {
    const res = await registerGuestCore(admin, base);
    if (!res.ok) throw new Error("registration failed");
    const client = createClient(
      process.env.SUPABASE_TEST_URL!,
      process.env.SUPABASE_TEST_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { error } = await client.auth.signInWithPassword({
      email: usernameToEmail("marco"),
      password: "123456",
    });
    expect(error).toBeNull();
    const { data } = await client.auth.getUser();
    expect(data.user?.id).toBe(res.userId);
  });

  it("rejects invalid name", async () => {
    expect(await registerGuestCore(admin, { ...base, displayName: "  " })).toEqual({
      ok: false,
      error: "invalid_name",
    });
    expect(
      await registerGuestCore(admin, { ...base, displayName: "x".repeat(41) }),
    ).toEqual({ ok: false, error: "invalid_name" });
  });

  describe("registerOrLogin (retry safe)", () => {
    const signIn: SignInFn = async (email, password) => {
      const client = createClient(
        process.env.SUPABASE_TEST_URL!,
        process.env.SUPABASE_TEST_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { error } = await client.auth.signInWithPassword({ email, password });
      return { error };
    };

    it("first call registers, second call with same PIN resumes", async () => {
      expect(await registerOrLogin(admin, signIn, base)).toEqual({ ok: true, mode: "registered" });
      expect(await registerOrLogin(admin, signIn, base)).toEqual({ ok: true, mode: "resumed" });
      const { count } = await admin.from("profiles").select("*", { count: "exact", head: true });
      expect(count).toBe(1);
    });

    it("same username with a different PIN is username_taken", async () => {
      await registerOrLogin(admin, signIn, base);
      expect(await registerOrLogin(admin, signIn, { ...base, pin: "654321" })).toEqual({
        ok: false,
        error: "username_taken",
      });
    });

    it("account created but sign-in failing is reported distinctly", async () => {
      const failing: SignInFn = async () => ({ error: { status: 500 } });
      expect(await registerOrLogin(admin, failing, base)).toEqual({
        ok: false,
        error: "created_login_failed",
      });
      const { data } = await admin.from("profiles").select("id").eq("username", "marco");
      expect(data).toHaveLength(1);
    });

    it("rate limit errors map to rate_limited", async () => {
      const limited: SignInFn = async () => ({
        error: { status: 429, code: "over_request_rate_limit" },
      });
      expect(await registerOrLogin(admin, limited, base)).toEqual({
        ok: false,
        error: "rate_limited",
      });
    });
  });
});

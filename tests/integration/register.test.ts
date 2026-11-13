import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/credentials";
import { registerGuestCore } from "@/lib/auth/register";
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
});

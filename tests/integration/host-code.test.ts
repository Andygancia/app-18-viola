import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { changeHostCodeCore } from "@/lib/auth/host-code";
import { loginWithNameCore } from "@/lib/auth/login";
import { updateGuestCore } from "@/lib/guests/manage";
import { admin, createGuest, resetDb } from "./helpers";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function signInFn() {
  const client = createClient(
    process.env.SUPABASE_TEST_URL!,
    process.env.SUPABASE_TEST_ANON_KEY!,
    noSession,
  );
  return (email: string, password: string) =>
    client.auth.signInWithPassword({ email, password });
}

describe("host code", () => {
  beforeEach(resetDb);

  it("host changes 4-digit pin to 8-digit code", async () => {
    const host = await createGuest("Capo", { host: true, pin: "1234" });
    const res = await changeHostCodeCore(admin, signInFn(), host.id, "1234", "24681357");
    expect(res).toEqual({ ok: true });

    const old = await loginWithNameCore(admin, signInFn(), { name: "Capo", pin: "1234" });
    expect(old.ok).toBe(false);
    const fresh = await loginWithNameCore(admin, signInFn(), { name: "Capo", pin: "24681357" });
    expect(fresh).toEqual({ ok: true, userId: host.id });

    const { data: pins } = await admin.from("guest_pins").select("pin").eq("user_id", host.id);
    expect(pins).toEqual([]);
    const { data: p } = await admin
      .from("profiles")
      .select("host_code_set_at")
      .eq("id", host.id)
      .single();
    expect(p?.host_code_set_at).not.toBeNull();
  });

  it("wrong current code is refused", async () => {
    const host = await createGuest("Capo", { host: true, pin: "1234" });
    const res = await changeHostCodeCore(admin, signInFn(), host.id, "9999", "24681357");
    expect(res).toEqual({ ok: false, error: "wrong_code" });
    const ok = await loginWithNameCore(admin, signInFn(), { name: "Capo", pin: "1234" });
    expect(ok.ok).toBe(true);
    const { data: pins } = await admin.from("guest_pins").select("pin").eq("user_id", host.id);
    expect(pins).toEqual([{ pin: "1234" }]);
    const { data: p } = await admin
      .from("profiles")
      .select("host_code_set_at")
      .eq("id", host.id)
      .single();
    expect(p?.host_code_set_at).toBeNull();
  });

  it("new code must be 8 digits", async () => {
    const host = await createGuest("Capo", { host: true, pin: "1234" });
    for (const next of ["1234", "123456789", "abcdefgh"]) {
      expect(await changeHostCodeCore(admin, signInFn(), host.id, "1234", next)).toEqual({
        ok: false,
        error: "invalid_code",
      });
    }
  });

  it("guest cannot use it", async () => {
    const guest = await createGuest("Ospite", { pin: "4321" });
    expect(await changeHostCodeCore(admin, signInFn(), guest.id, "4321", "24681357")).toEqual({
      ok: false,
      error: "not_host",
    });
  });

  it("updateGuestCore refuses a host pin", async () => {
    const host = await createGuest("Capo", { host: true, pin: "1234" });
    for (const pin of ["5555", "24681357"]) {
      expect(await updateGuestCore(admin, { id: host.id, pin })).toEqual({
        ok: false,
        error: "host_code",
      });
    }
  });

  it("repeated wrong current codes lock the change", async () => {
    const host = await createGuest("Capo", { host: true, pin: "1234" });
    for (let i = 0; i < 5; i++) {
      expect(await changeHostCodeCore(admin, signInFn(), host.id, "9999", "24681357")).toEqual({
        ok: false,
        error: "wrong_code",
      });
    }
    expect(await changeHostCodeCore(admin, signInFn(), host.id, "1234", "24681357")).toEqual({
      ok: false,
      error: "locked",
    });
  });
});

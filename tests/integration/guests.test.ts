import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { loginWithNameCore } from "@/lib/auth/login";
import {
  createGuestCore,
  deleteGuestCore,
  setCheckedInCore,
  updateGuestCore,
} from "@/lib/guests/manage";
import { startMissionsPhase } from "@/lib/missions/phase";
import { admin, createGuest, releaseWholePlan, resetDb, startMissionsNow } from "./helpers";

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

async function authCount(): Promise<number> {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.length;
}

describe("host-created guests", () => {
  beforeEach(resetDb);

  it("host creates guest with suggested pin", async () => {
    const res = await createGuestCore(admin, { name: "Marco R." });
    if (!res.ok) throw new Error(res.error);
    expect(res.pin).toMatch(/^\d{4}$/);
    const { data: p } = await admin.from("profiles").select("*").eq("id", res.id).single();
    expect(p.login_name).toBe("marco r.");
    expect(p.display_name).toBe("Marco R.");
    expect(p.checked_in_at).toBeNull();
    const { data: pin } = await admin.from("guest_pins").select("pin").eq("user_id", res.id).single();
    expect(pin?.pin).toBe(res.pin);
  });

  it("duplicate name or pin rejected", async () => {
    const first = await createGuestCore(admin, { name: "Nicolò", pin: "1111" });
    expect(first.ok).toBe(true);
    const before = await authCount();
    expect(await createGuestCore(admin, { name: " NICOLO ", pin: "2222" })).toEqual({
      ok: false,
      error: "name_taken",
    });
    expect(await createGuestCore(admin, { name: "Altro", pin: "1111" })).toEqual({
      ok: false,
      error: "pin_taken",
    });
    expect(await authCount()).toBe(before);
  });

  it("login with name and pin checks in", async () => {
    const res = await createGuestCore(admin, { name: "Marco R.", pin: "0042" });
    if (!res.ok) throw new Error(res.error);
    const login = await loginWithNameCore(admin, signInFn(), { name: " marco r. ", pin: "0042" });
    expect(login).toEqual({ ok: true, userId: res.id });
    const { data: a } = await admin.from("profiles").select("checked_in_at").eq("id", res.id).single();
    expect(a?.checked_in_at).not.toBeNull();
    await loginWithNameCore(admin, signInFn(), { name: "Marco R.", pin: "0042" });
    const { data: b } = await admin.from("profiles").select("checked_in_at").eq("id", res.id).single();
    expect(b?.checked_in_at).toBe(a?.checked_in_at);
  });

  it("unknown name is counted but never reaches Supabase sign-in", async () => {
    let called = false;
    const unknown = await loginWithNameCore(
      admin,
      async () => {
        called = true;
        return { error: null };
      },
      { name: "Nessuno", pin: "1234" },
    );
    expect(unknown).toEqual({ ok: false, error: "invalid_credentials" });
    expect(called).toBe(false);
    const { data } = await admin.from("login_attempts").select("login_name");
    expect(data!.map((r) => r.login_name)).toEqual(["nessuno"]);
  });

  it("editing pin or name clears login attempts", async () => {
    const res = await createGuestCore(admin, { name: "Marco", pin: "1234" });
    if (!res.ok) throw new Error(res.error);
    for (let i = 0; i < 6; i++) {
      await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "9999" });
    }
    const locked = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" });
    expect(locked).toEqual({ ok: false, error: "locked" });
    await updateGuestCore(admin, { id: res.id, pin: "4321" });
    const { data } = await admin.from("login_attempts").select("login_name");
    expect(data).toEqual([]);
    const ok = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "4321" });
    expect(ok.ok).toBe(true);
  });

  it("wrong pin and unknown name give same error", async () => {
    await createGuestCore(admin, { name: "Marco", pin: "1234" });
    const wrong = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "9999" });
    const unknown = await loginWithNameCore(admin, signInFn(), { name: "Nessuno", pin: "1234" });
    expect(wrong).toEqual({ ok: false, error: "invalid_credentials" });
    expect(unknown).toEqual(wrong);
    const { data } = await admin.from("login_attempts").select("login_name");
    expect(data!.map((r) => r.login_name).sort()).toEqual(["marco", "nessuno"]);
  });

  it("five failures lock the name", async () => {
    const res = await createGuestCore(admin, { name: "Marco", pin: "1234" });
    if (!res.ok) throw new Error(res.error);
    for (let i = 0; i < 5; i++) {
      const r = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "0000" });
      expect(r).toEqual({ ok: false, error: "invalid_credentials" });
    }
    expect(await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" })).toEqual({
      ok: false,
      error: "locked",
    });
    await admin
      .from("login_attempts")
      .update({ locked_until: new Date(Date.now() - 1000).toISOString() })
      .eq("login_name", "marco");
    expect(await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" })).toEqual({
      ok: true,
      userId: res.id,
    });
    const { data } = await admin.from("login_attempts").select("*").eq("login_name", "marco");
    expect(data).toEqual([]);
  });

  it("pin change updates login", async () => {
    const res = await createGuestCore(admin, { name: "Marco", pin: "1234" });
    if (!res.ok) throw new Error(res.error);
    expect(await updateGuestCore(admin, { id: res.id, pin: "5678" })).toEqual({ ok: true });
    expect(await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" })).toEqual({
      ok: false,
      error: "invalid_credentials",
    });
    expect((await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "5678" })).ok).toBe(true);
  });

  it("first login during missions assigns late joiner", async () => {
    await createGuest("host", { host: true });
    for (let i = 0; i < 8; i++) await createGuest(`guest${i}`);
    await startMissionsNow();
    const res = await createGuestCore(admin, { name: "Tardivo", pin: "4321" });
    if (!res.ok) throw new Error(res.error);
    expect(await loginWithNameCore(admin, signInFn(), { name: "Tardivo", pin: "4321" })).toEqual({
      ok: true,
      userId: res.id,
    });
    // Their plan rows fire when due (the login checked them in).
    await releaseWholePlan();
    const { data: indiv } = await admin
      .from("assignments")
      .select("id, missions!inner(kind)")
      .eq("user_id", res.id)
      .eq("missions.kind", "individual");
    expect(indiv).toHaveLength(3);
    const { data: gm } = await admin.from("group_members").select("group_id").eq("user_id", res.id);
    expect(gm).toHaveLength(1);
  });

  it("guest cannot read pins", async () => {
    const h = await createGuest("host", { host: true });
    const a = await createGuest("alice");
    await createGuest("bob");
    const { data: asGuest } = await a.client.from("guest_pins").select("*");
    expect(asGuest).toEqual([]);
    const { data: asHost } = await h.client.from("guest_pins").select("*");
    expect(asHost).toHaveLength(3);
  });

  it("guest cannot rename self", async () => {
    const a = await createGuest("alice");
    const { error } = await a.client.from("profiles").update({ display_name: "Mallory" }).eq("id", a.id);
    expect(error).not.toBeNull();
  });

  it("host cannot be deleted", async () => {
    const h = await createGuest("host", { host: true });
    await expect(deleteGuestCore(admin, h.id)).rejects.toThrow("cannot_delete_host");
    const g = await createGuest("alice");
    await deleteGuestCore(admin, g.id);
    const { data } = await admin.from("profiles").select("id").eq("id", g.id);
    expect(data).toEqual([]);
  });

  it("concurrent wrong pins cannot beat the lockout", async () => {
    await createGuestCore(admin, { name: "Marco", pin: "1234" });
    await Promise.all(
      Array.from({ length: 10 }, () =>
        loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "0000" }),
      ),
    );
    expect(await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" })).toEqual({
      ok: false,
      error: "locked",
    });
    const { data } = await admin.from("login_attempts").select("failures, locked_until");
    expect(data).toHaveLength(1);
    expect(data![0].locked_until).not.toBeNull();
  });

  it("name variants share one counter", async () => {
    await createGuestCore(admin, { name: "Marco", pin: "1234" });
    await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "0000" });
    await loginWithNameCore(admin, signInFn(), { name: " MARCO ", pin: "0000" });
    const { data } = await admin.from("login_attempts").select("login_name, failures");
    expect(data).toEqual([{ login_name: "marco", failures: 2 }]);
  });

  it("host marking a guest present during missions gives missions", async () => {
    await createGuest("host", { host: true });
    for (let i = 0; i < 8; i++) await createGuest(`guest${i}`);
    await startMissionsNow();
    const res = await createGuestCore(admin, { name: "Tardivo", pin: "4321" });
    if (!res.ok) throw new Error(res.error);
    await setCheckedInCore(admin, res.id, true);
    // Their plan rows fire when due (now present).
    await releaseWholePlan();
    const { data: indiv } = await admin
      .from("assignments")
      .select("id, missions!inner(kind)")
      .eq("user_id", res.id)
      .eq("missions.kind", "individual");
    expect(indiv).toHaveLength(3);
    const { data: gm } = await admin.from("group_members").select("group_id").eq("user_id", res.id);
    expect(gm).toHaveLength(1);
  });

  it("guest checked in earlier by the host still gets missions at login", async () => {
    await createGuest("host", { host: true });
    for (let i = 0; i < 8; i++) await createGuest(`guest${i}`);
    const res = await createGuestCore(admin, { name: "Tardivo", pin: "4321" });
    if (!res.ok) throw new Error(res.error);
    await setCheckedInCore(admin, res.id, true); // still arrival: no missions yet
    expect(await admin.from("assignments").select("id").eq("user_id", res.id)).toMatchObject({ data: [] });
    await startMissionsPhase(admin);
    // Every row due: the login runs the engine.
    await admin
      .from("mission_plan")
      .update({ planned_at: new Date(Date.now() - 60_000).toISOString() })
      .in("status", ["planned", "waiting"]);
    await loginWithNameCore(admin, signInFn(), { name: "Tardivo", pin: "4321" });
    const { data: asg } = await admin.from("assignments").select("id").eq("user_id", res.id);
    expect(asg!.length).toBeGreaterThan(0);
    const { data: gm } = await admin.from("group_members").select("group_id").eq("user_id", res.id);
    expect(gm).toHaveLength(1);
  });

  it("guest cannot read login_attempts or change login identity", async () => {
    const a = await createGuest("alice");
    await loginWithNameCore(admin, signInFn(), { name: "alice", pin: "0000" });
    const { data } = await a.client.from("login_attempts").select("*");
    expect(data ?? []).toEqual([]);
    for (const patch of [{ login_name: "x" }, { username: "g_hacked0000" }]) {
      const { error } = await a.client.from("profiles").update(patch).eq("id", a.id);
      expect(error).not.toBeNull();
    }
    const { error: rpcErr } = await a.client.rpc("register_login_attempt", { p_login_name: "alice" });
    expect(rpcErr).not.toBeNull();
  });

  it("pin_taken on update leaves the name unchanged", async () => {
    await createGuestCore(admin, { name: "Anna", pin: "1111" });
    const b = await createGuestCore(admin, { name: "Bruno", pin: "2222" });
    if (!b.ok) throw new Error(b.error);
    expect(await updateGuestCore(admin, { id: b.id, name: "Brunone", pin: "1111" })).toEqual({
      ok: false,
      error: "pin_taken",
    });
    const { data } = await admin.from("profiles").select("display_name").eq("id", b.id).single();
    expect(data?.display_name).toBe("Bruno");
    expect(await updateGuestCore(admin, { id: b.id, name: "x".repeat(41) })).toEqual({
      ok: false,
      error: "invalid_name",
    });
  });
});

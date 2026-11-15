import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { loginWithNameCore } from "@/lib/auth/login";
import { postLoginPath } from "@/lib/auth/destination";
import { saveEveningCore } from "@/lib/evenings/save";
import { createGuestCore, setCheckedInCore } from "@/lib/guests/manage";
import { assignLateJoiner, startMissionsPhase } from "@/lib/missions/phase";
import { admin, createGuest, resetDb } from "./helpers";

async function insertOne(table: string, row: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id as number;
}

async function rowsFor(table: string, userId: string): Promise<number> {
  const { count, error } = await admin
    .from(table)
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) throw error;
  return count ?? 0;
}

describe("access user type", () => {
  beforeEach(resetDb);

  it("createGuestCore with role access creates an unchecked access profile", async () => {
    const res = await createGuestCore(admin, { name: "Porta", role: "access" });
    if (!res.ok) throw new Error(res.error);
    const { data } = await admin
      .from("profiles")
      .select("role, checked_in_at, is_host")
      .eq("id", res.id)
      .single();
    expect(data).toEqual({ role: "access", checked_in_at: null, is_host: false });

    const plain = await createGuestCore(admin, { name: "Anna" });
    if (!plain.ok) throw new Error(plain.error);
    const { data: p } = await admin.from("profiles").select("role").eq("id", plain.id).single();
    expect(p!.role).toBe("guest");
  });

  it("setCheckedInCore rejects an access user", async () => {
    const x = await createGuest("Porta", { role: "access" });
    await expect(setCheckedInCore(admin, x.id, true)).rejects.toThrow("access_user");
    const { data } = await admin.from("profiles").select("checked_in_at").eq("id", x.id).single();
    expect(data!.checked_in_at).toBeNull();
  });

  it("startMissionsPhase ignores an access user even if checked_in_at is set", async () => {
    await createGuest("Host", { host: true });
    const guests = [];
    for (let i = 0; i < 4; i++) guests.push(await createGuest(`guest${i}`));
    const x = await createGuest("Porta", { role: "access", checkedIn: true });
    const { data: xp } = await admin.from("profiles").select("checked_in_at").eq("id", x.id).single();
    expect(xp!.checked_in_at).not.toBeNull();
    for (let i = 0; i < 6; i++) {
      await insertOne("missions", { kind: "individual", title: `i${i}`, points: 10 });
    }
    await insertOne("missions", { kind: "group", title: "g", points: 10 });
    const only = await insertOne("missions", {
      kind: "individual", title: "o", points: 10, audience: "only",
    });
    await admin.from("mission_audience").insert({ mission_id: only, user_id: x.id });

    const summary = await startMissionsPhase(admin);
    expect(summary.players).toBe(4);
    expect(await rowsFor("assignments", x.id)).toBe(0);
    expect(await rowsFor("group_members", x.id)).toBe(0);
    for (const g of guests) expect(await rowsFor("group_members", g.id)).toBe(1);

    // A late-join path never adds them either.
    await assignLateJoiner(admin, x.id);
    expect(await rowsFor("assignments", x.id)).toBe(0);
    expect(await rowsFor("group_members", x.id)).toBe(0);
  });

  it("loginWithNameCore keeps an access user unchecked", async () => {
    await createGuest("Porta", { role: "access", pin: "0042" });
    await createGuest("Anna", { pin: "0043", checkedIn: false });
    const client = createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = (email: string, password: string) => client.auth.signInWithPassword({ email, password });
    expect((await loginWithNameCore(admin, signIn, { name: "Porta", pin: "0042" })).ok).toBe(true);
    expect((await loginWithNameCore(admin, signIn, { name: "Anna", pin: "0043" })).ok).toBe(true);
    const { data } = await admin.from("profiles").select("login_name, checked_in_at").order("login_name");
    const byName = new Map((data ?? []).map((r) => [r.login_name, r.checked_in_at]));
    expect(byName.get("porta")).toBeNull();
    expect(byName.get("anna")).not.toBeNull();
  });

  it("startMissionsPhase gives no specific mission to an access user", async () => {
    await createGuest("Anna");
    const x = await createGuest("Porta", { role: "access", checkedIn: true });
    await insertOne("missions", { kind: "specific", title: "s", points: 10, target_user_id: x.id });
    await startMissionsPhase(admin);
    expect(await rowsFor("assignments", x.id)).toBe(0);
  });

  it("postLoginPath returns /accesso for access users", async () => {
    const host = await createGuest("Host", { host: true });
    const g = await createGuest("Anna");
    const x = await createGuest("Porta", { role: "access" });
    expect(await postLoginPath(x.client)).toBe("/accesso");
    expect(await postLoginPath(g.client)).toBe("/home");
    expect(await postLoginPath(host.client)).toBe("/host");
  });

  it("saveEveningCore excludes access users", async () => {
    const host = await createGuest("Host", { host: true });
    await createGuest("Anna");
    await createGuest("Porta", { role: "access", checkedIn: true });
    const res = await saveEveningCore(host.client, { name: "S", eventDate: "2026-11-14" });
    if (!res.ok) throw new Error("save failed");
    expect(res.guests).toBe(1);
    const { data } = await admin
      .from("saved_evening_guests")
      .select("display_name")
      .eq("evening_id", res.id);
    expect(data).toEqual([{ display_name: "Anna" }]);
  });

  it("an access user can read the guest list with presence fields", async () => {
    const x = await createGuest("Porta", { role: "access" });
    await createGuest("Anna");
    await createGuest("Bruno", { checkedIn: false });
    const { data, error } = await x.client
      .from("profiles")
      .select("display_name, nickname, checked_in_at, role, is_host, disabled_at")
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null);
    expect(error).toBeNull();
    const byName = Object.fromEntries((data ?? []).map((r) => [r.display_name, r.checked_in_at]));
    expect(Object.keys(byName).sort()).toEqual(["Anna", "Bruno"]);
    expect(byName.Anna).not.toBeNull();
    expect(byName.Bruno).toBeNull();
  });
});

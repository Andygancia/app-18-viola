import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { loginWithNameCore } from "../../src/lib/auth/login";
import { isResetConfirmed, resetEveningCore } from "../../src/lib/evenings/reset";
import { saveEveningCore } from "../../src/lib/evenings/save";
import { admin, createGuest, resetDb } from "./helpers";

const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

async function setup() {
  const host = await createGuest("Host", { host: true, pin: "1111" });
  const a = await createGuest("Anna");
  const b = await createGuest("Bruno");
  const c = await createGuest("Carla");
  for (const [g, title] of [[a, "Anna song"], [b, "Bruno song"]] as const) {
    const { error } = await g.client.from("song_requests").insert({ user_id: g.id, title, artist: "x" });
    if (error) throw error;
  }
  await admin.from("event_settings").update({ phase: "missions", leaderboard_visible: true }).eq("id", 1);
  const { data: ind } = await admin.from("missions").select("id").eq("kind", "individual");
  const { data: grp } = await admin.from("missions").select("id").eq("kind", "group");
  const { data: spec, error: sErr } = await admin
    .from("missions")
    .insert({ kind: "specific", title: "solo per Anna", points: 5, target_user_id: a.id })
    .select("id")
    .single();
  if (sErr) throw sErr;
  const { data: asg, error: aErr } = await admin
    .from("assignments")
    .insert({ mission_id: ind![0].id, user_id: a.id })
    .select("id")
    .single();
  if (aErr) throw aErr;
  const { data: group } = await admin.from("groups").insert({ name: "Squadra 1" }).select("id").single();
  await admin.from("group_members").insert([
    { group_id: group!.id, user_id: a.id },
    { group_id: group!.id, user_id: b.id },
  ]);
  await admin.from("assignments").insert({ mission_id: grp![0].id, group_id: group!.id });
  await admin.from("assignments").insert({ mission_id: spec.id, user_id: a.id });

  const subId = crypto.randomUUID();
  const path = `${a.id}/${subId}.jpg`;
  const up = await a.client.storage.from("proofs").upload(path, jpeg(), { contentType: "image/jpeg" });
  if (up.error) throw up.error;
  const { error: subErr } = await a.client
    .from("submissions")
    .insert({ id: subId, assignment_id: asg.id, submitted_by: a.id, photo_path: path });
  if (subErr) throw subErr;

  const { data: wave } = await admin
    .from("waves")
    .insert({ name: "Ondata", status: "released", released_at: new Date().toISOString() })
    .select("id")
    .single();
  await admin.from("waves").insert({
    name: "Programmata",
    status: "scheduled",
    scheduled_at: new Date(Date.now() + 3600_000).toISOString(),
  });
  await admin.from("notifications").insert({ user_id: c.id, kind: "wave_released", title: "t", body: "b" });
  const saved = await saveEveningCore(host.client, { name: "Festa", eventDate: "2026-11-13" });
  if (!saved.ok) throw new Error("save failed");
  return { host, a, b, c, wave, saved };
}

const count = async (table: string) => {
  const { count } = await admin.from(table).select("*", { count: "exact", head: true });
  return count ?? 0;
};

describe("reset evening", () => {
  beforeEach(resetDb);

  it("confirm text required", () => {
    expect(isResetConfirmed("RESET")).toBe(true);
    expect(isResetConfirmed("  RESET ")).toBe(true);
    expect(isResetConfirmed("reset")).toBe(false);
    expect(isResetConfirmed("RESET!")).toBe(false);
    expect(isResetConfirmed("")).toBe(false);
  });

  it("guests and their data are gone", async () => {
    const { host } = await setup();
    const missionsBefore = await count("missions");
    expect(missionsBefore).toBeGreaterThan(0);
    const res = await resetEveningCore(admin);
    expect(res.guestsRemoved).toBe(3);

    const { data: profiles } = await admin.from("profiles").select("id");
    expect(profiles?.map((p) => p.id)).toEqual([host.id]);
    const { data: users } = await admin.auth.admin.listUsers();
    expect(users.users.map((u) => u.id)).toEqual([host.id]);
    for (const t of [
      "song_requests", "submissions", "assignments", "groups", "group_members",
      "notifications", "login_attempts", "webauthn_challenges", "passkeys", "push_subscriptions",
    ]) {
      expect(await count(t), t).toBe(0);
    }
    const { data: pins } = await admin.from("guest_pins").select("user_id");
    expect(pins?.every((p) => p.user_id === host.id)).toBe(true);
  });

  it("missions waves and info are kept", async () => {
    await setup();
    const { count: ind } = await admin.from("missions").select("*", { count: "exact", head: true }).eq("kind", "individual");
    const { count: grp } = await admin.from("missions").select("*", { count: "exact", head: true }).eq("kind", "group");
    const info = await count("info_sections");
    await resetEveningCore(admin);
    const { count: ind2 } = await admin.from("missions").select("*", { count: "exact", head: true }).eq("kind", "individual");
    const { count: grp2 } = await admin.from("missions").select("*", { count: "exact", head: true }).eq("kind", "group");
    const { count: spec } = await admin.from("missions").select("*", { count: "exact", head: true }).eq("kind", "specific");
    expect(ind2).toBe(ind);
    expect(grp2).toBe(grp);
    expect(spec).toBe(0);
    expect(await count("info_sections")).toBe(info);
    const { data: waves } = await admin.from("waves").select("status, scheduled_at, released_at");
    expect(waves?.length).toBe(2);
    for (const w of waves ?? []) {
      expect(w).toEqual({ status: "draft", scheduled_at: null, released_at: null });
    }
  });

  it("settings reset", async () => {
    await setup();
    await admin.from("event_settings").update({ group_size: 5, auto_approve: true }).eq("id", 1);
    await resetEveningCore(admin);
    const { data } = await admin.from("event_settings").select("*").eq("id", 1).single();
    expect(data?.phase).toBe("arrival");
    expect(data?.leaderboard_visible).toBe(false);
    expect(data?.group_size).toBe(5);
    expect(data?.auto_approve).toBe(true);
  });

  it("photos removed", async () => {
    const { a } = await setup();
    // A second photo and a stray object elsewhere: the bucket must end empty.
    await a.client.storage.from("proofs").upload(`${a.id}/${crypto.randomUUID()}.jpg`, jpeg(), { contentType: "image/jpeg" });
    const res = await resetEveningCore(admin);
    expect(res.photosRemoved).toBeGreaterThanOrEqual(2);
    const { data: top } = await admin.storage.from("proofs").list("", { limit: 100 });
    expect(top ?? []).toEqual([]);
  });

  it("host keeps access", async () => {
    const { saved } = await setup();
    await resetEveningCore(admin);
    const client = createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_ANON_KEY!, {
      auth: { persistSession: false },
    });
    const res = await loginWithNameCore(
      admin,
      (email, password) => client.auth.signInWithPassword({ email, password }),
      { name: "Host", pin: "1111" },
    );
    expect(res.ok).toBe(true);
    const { data } = await admin.from("saved_evenings").select("id");
    expect(data?.map((r) => r.id)).toEqual([saved.ok ? saved.id : -1]);
    expect(await count("saved_evening_guests")).toBeGreaterThan(0);
  });

  it("guest cannot call reset_evening", async () => {
    const a = await createGuest("Anna");
    const { error } = await a.client.rpc("reset_evening");
    expect(error).not.toBeNull();
    expect(await count("profiles")).toBe(1);
  });
});

describe("reset evening avatars", () => {
  beforeEach(resetDb);

  it("removes avatar files", async () => {
    const { a } = await setup();
    const path = `${a.id}/${crypto.randomUUID()}.jpg`;
    const up = await a.client.storage.from("avatars").upload(path, jpeg(), { contentType: "image/jpeg" });
    if (up.error) throw up.error;
    const res = await resetEveningCore(admin);
    const { data: top } = await admin.storage.from("avatars").list("");
    expect(top ?? []).toEqual([]);
    const { data: proofs } = await admin.storage.from("proofs").list("");
    expect(proofs ?? []).toEqual([]);
    expect(res.photosRemoved).toBeGreaterThanOrEqual(1);
  });

  it("clears the host's dangling avatar_path", async () => {
    const { host } = await setup();
    const path = `${host.id}/${crypto.randomUUID()}.jpg`;
    const up = await host.client.storage.from("avatars").upload(path, jpeg(), { contentType: "image/jpeg" });
    if (up.error) throw up.error;
    const set = await admin.from("profiles").update({ avatar_path: path }).eq("id", host.id);
    if (set.error) throw set.error;
    await resetEveningCore(admin);
    const { data } = await admin.from("profiles").select("id, avatar_path").not("avatar_path", "is", null);
    expect(data ?? []).toEqual([]);
    const { data: hostRow } = await admin.from("profiles").select("avatar_path").eq("id", host.id).single();
    expect(hostRow!.avatar_path).toBeNull();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { createGuestCore } from "@/lib/guests/manage";
import { loginWithNameCore } from "@/lib/auth/login";
import { upsertMissionCore } from "@/lib/missions/manage";
import { startMissionsPhase } from "@/lib/missions/phase";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function setup(n = 6, group_size = 3): Promise<{ host: G; guests: G[] }> {
  const host = await createGuest("host", { host: true });
  const guests: G[] = [];
  for (let i = 0; i < n; i++) guests.push(await createGuest(`guest${i}`));
  await admin.from("event_settings").update({ group_size }).eq("id", 1);
  return { host, guests };
}

async function mission(fields: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "m", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function wave(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("waves")
    .insert({ name: "Ondata", ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function assign(missionId: number, userId: string) {
  const { data, error } = await admin
    .from("assignments")
    .insert({ mission_id: missionId, user_id: userId })
    .select("id, released_at, expires_at")
    .single();
  if (error) throw error;
  return data as { id: number; released_at: string; expires_at: string | null };
}

const near = (a: string | null, b: number) => {
  expect(a).not.toBeNull();
  expect(Math.abs(Date.parse(a!) - b)).toBeLessThan(5000);
};

async function setPhase(phase: string) {
  await admin.from("event_settings").update({ phase }).eq("id", 1);
}

describe("timed missions", () => {
  beforeEach(resetDb);

  it("expiry computed from duration", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const a = await assign(await mission({ duration_minutes: 15 }), guests[0].id);
    near(a.expires_at, Date.parse(a.released_at) + 15 * 60_000);
  });

  it("absolute deadline caps duration", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const deadline = Date.now() + 10 * 60_000;
    const a = await assign(
      await mission({ duration_minutes: 60, deadline_at: new Date(deadline).toISOString() }),
      guests[0].id,
    );
    near(a.expires_at, deadline);
  });

  it("no limits means no expiry", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const a = await assign(await mission({}), guests[0].id);
    expect(a.expires_at).toBeNull();
  });

  it("extending a deadline updates existing assignments and re-arms the reminder", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const deadline = Date.now() + 10 * 60_000;
    const m = await mission({ deadline_at: new Date(deadline).toISOString() });
    const a = await assign(m, guests[0].id);
    near(a.expires_at, deadline);
    await admin.from("assignments").update({ reminded_at: new Date().toISOString() }).eq("id", a.id);

    const later = Date.now() + 90 * 60_000;
    await admin.from("missions").update({ deadline_at: new Date(later).toISOString() }).eq("id", m);
    const { data } = await admin.from("assignments").select("expires_at, reminded_at").eq("id", a.id).single();
    near(data!.expires_at, later);
    expect(data!.reminded_at).toBeNull();
  });

  it("changing the duration recomputes expiry, shortening keeps reminded_at, clearing both gives null", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const m = await mission({ duration_minutes: 30 });
    const a = await assign(m, guests[0].id);
    await admin.from("assignments").update({ reminded_at: new Date().toISOString() }).eq("id", a.id);

    await admin.from("missions").update({ duration_minutes: 10 }).eq("id", m);
    let { data } = await admin.from("assignments").select("expires_at, reminded_at").eq("id", a.id).single();
    near(data!.expires_at, Date.parse(a.released_at) + 10 * 60_000);
    expect(data!.reminded_at).not.toBeNull();

    await admin.from("missions").update({ duration_minutes: null }).eq("id", m);
    ({ data } = await admin.from("assignments").select("expires_at, reminded_at").eq("id", a.id).single());
    expect(data!.expires_at).toBeNull();
  });

  it("submission after expiry rejected", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const a = await assign(await mission({ duration_minutes: 15, requires_photo: false }), guests[0].id);
    await admin
      .from("assignments")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", a.id);
    const { error } = await guests[0].client
      .from("submissions")
      .insert({ assignment_id: a.id, submitted_by: guests[0].id });
    expect(error).not.toBeNull();
    const res = await createSubmissionCore(guests[0].client, guests[0].id, {
      assignmentId: a.id,
      photoPath: null,
    });
    expect(res).toEqual({ ok: false, error: "expired" });
  });

  it("submission made in time can be approved after expiry", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const a = await assign(await mission({ duration_minutes: 15 }), guests[0].id);
    const { data: sub, error } = await guests[0].client
      .from("submissions")
      .insert({ assignment_id: a.id, submitted_by: guests[0].id })
      .select("id")
      .single();
    expect(error).toBeNull();
    await admin
      .from("assignments")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", a.id);
    const host = await createGuest("host2", { host: true });
    const { error: upErr } = await host.client
      .from("submissions")
      .update({ status: "approved" })
      .eq("id", sub!.id);
    expect(upErr).toBeNull();
    const { data } = await admin.from("submissions").select("status").eq("id", sub!.id).single();
    expect(data?.status).toBe("approved");
  });
});

describe("waves", () => {
  beforeEach(resetDb);

  it("wave missions not assigned at start", async () => {
    await setup(6);
    const w = await wave();
    const m = await mission({ wave_id: w });
    const g = await mission({ kind: "group", wave_id: w });
    await startMissionsPhase(admin);
    const { data } = await admin.from("assignments").select("id").in("mission_id", [m, g]);
    expect(data).toHaveLength(0);
  });

  it("release all wave assigns every player and group", async () => {
    await setup(6, 3);
    const w = await wave();
    await mission({ wave_id: w });
    await mission({ kind: "group", wave_id: w });
    await startMissionsPhase(admin);
    const { data: n, error } = await admin.rpc("release_wave", { p_wave_id: w });
    expect(error).toBeNull();
    expect(n).toBe(8);
    const { data: row } = await admin.from("waves").select("status, released_at").eq("id", w).single();
    expect(row?.status).toBe("released");
    expect(row?.released_at).not.toBeNull();
  });

  it("release random wave assigns target_count players", async () => {
    await setup(6, 3);
    const w = await wave({ target_mode: "random", target_count: 2 });
    const m = await mission({ wave_id: w });
    await startMissionsPhase(admin);
    const { data: n } = await admin.rpc("release_wave", { p_wave_id: w });
    expect(n).toBe(2);
    const { data } = await admin.from("assignments").select("user_id").eq("mission_id", m);
    expect(new Set(data!.map((r) => r.user_id)).size).toBe(2);
  });

  it("release is idempotent", async () => {
    await setup(6, 3);
    const w = await wave();
    const m = await mission({ wave_id: w });
    await startMissionsPhase(admin);
    await admin.rpc("release_wave", { p_wave_id: w });
    const { data: again } = await admin.rpc("release_wave", { p_wave_id: w });
    expect(again).toBe(0);
    const { data } = await admin.from("assignments").select("id").eq("mission_id", m);
    expect(data).toHaveLength(6);
  });

  it("release before missions phase fails", async () => {
    await setup(2);
    const w = await wave();
    await mission({ wave_id: w });
    const { error } = await admin.rpc("release_wave", { p_wave_id: w });
    expect(error?.message).toContain("phase_not_missions");
  });

  it("due scheduled waves are released", async () => {
    await setup(4, 2);
    const past = await wave({ status: "scheduled", scheduled_at: new Date(Date.now() - 60_000).toISOString() });
    const future = await wave({ status: "scheduled", scheduled_at: new Date(Date.now() + 3_600_000).toISOString() });
    await mission({ wave_id: past });
    await mission({ wave_id: future });
    await startMissionsPhase(admin);
    const { data: n, error } = await admin.rpc("release_due_waves");
    expect(error).toBeNull();
    expect(n).toBe(1);
    const { data } = await admin.from("waves").select("id, status");
    expect(data!.find((r) => r.id === past)?.status).toBe("released");
    expect(data!.find((r) => r.id === future)?.status).toBe("scheduled");
  });

  it("late joiner gets released all-waves", async () => {
    await setup(4, 2);
    const wAll = await wave();
    const wRandom = await wave({ target_mode: "random", target_count: 1 });
    const mAll = await mission({ wave_id: wAll, duration_minutes: 30 });
    const mRandom = await mission({ wave_id: wRandom });
    await startMissionsPhase(admin);
    await admin.rpc("release_wave", { p_wave_id: wAll });
    await admin.rpc("release_wave", { p_wave_id: wRandom });

    const created = await createGuestCore(admin, { name: "Tardivo", pin: "4321" });
    if (!created.ok) throw new Error("create failed");
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient(
      process.env.SUPABASE_TEST_URL!,
      process.env.SUPABASE_TEST_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const res = await loginWithNameCore(
      admin,
      (email, password) => client.auth.signInWithPassword({ email, password }),
      { name: "Tardivo", pin: "4321" },
    );
    if (!res.ok) throw new Error("login failed");
    const { data } = await admin
      .from("assignments")
      .select("mission_id, released_at, expires_at")
      .eq("user_id", res.userId);
    const got = data!.find((r) => r.mission_id === mAll);
    expect(got).toBeDefined();
    near(got!.expires_at, Date.parse(got!.released_at) + 30 * 60_000);
    expect(data!.some((r) => r.mission_id === mRandom)).toBe(false);
  });
});

describe("waves permissions", () => {
  beforeEach(resetDb);

  it("guest cannot release waves", async () => {
    const { guests } = await setup(2);
    const w = await wave();
    const { error } = await guests[0].client.rpc("release_wave", { p_wave_id: w });
    expect(error).not.toBeNull();
  });

  it("guest cannot read waves", async () => {
    const { guests } = await setup(2);
    await wave();
    const { data } = await guests[0].client.from("waves").select("id");
    expect(data).toEqual([]);
  });
});

describe("mission timing validation", () => {
  beforeEach(resetDb);
  const base = { kind: "individual" as const, title: "x", description: "", points: 5, requiresPhoto: true, active: true };

  it("validates duration, deadline and wave", async () => {
    await setup(1);
    const bad = { ok: false, error: "invalid" };
    expect(await upsertMissionCore(admin, { ...base, durationMinutes: 0 })).toEqual(bad);
    expect(await upsertMissionCore(admin, { ...base, durationMinutes: 1441 })).toEqual(bad);
    expect(await upsertMissionCore(admin, { ...base, durationMinutes: 1.5 })).toEqual(bad);
    expect(await upsertMissionCore(admin, { ...base, deadlineAt: "nope" })).toEqual(bad);
    expect(await upsertMissionCore(admin, { ...base, waveId: 1.5 })).toEqual(bad);
    expect(
      await upsertMissionCore(admin, { ...base, kind: "specific", targetUserId: "x", waveId: 1 }),
    ).toEqual(bad);
    const w = await wave();
    const ok = await upsertMissionCore(admin, {
      ...base,
      durationMinutes: 30,
      deadlineAt: "2030-01-01T10:00:00Z",
      waveId: w,
    });
    expect(ok.ok).toBe(true);
  });
});

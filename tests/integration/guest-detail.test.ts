import { beforeEach, describe, expect, it } from "vitest";
import { awardBonusCore } from "@/lib/bonus/manage";
import { loadGuestDetail } from "@/lib/guests/detail";
import { moveGuestToGroupCore } from "@/lib/guests/move-group";
import { admin, createGuest, resetDb } from "./helpers";

async function setPhase(phase: "arrival" | "missions" | "finished") {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function memberships(userId: string): Promise<number[]> {
  const { data, error } = await admin.from("group_members").select("group_id").eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((r) => r.group_id as number);
}

async function makeGroups(n: number): Promise<number[]> {
  const { data, error } = await admin
    .from("groups")
    .insert(Array.from({ length: n }, (_, i) => ({ name: `Team ${i + 1}` })))
    .select("id")
    .order("id");
  if (error) throw error;
  return data!.map((g) => g.id as number);
}

describe("loadGuestDetail", () => {
  beforeEach(resetDb);

  it("returns every section for a guest, total = missions + bonus, photo signed", async () => {
    const host = await createGuest("host", { host: true });
    const anna = await createGuest("anna");
    const bruno = await createGuest("bruno");
    const [g1] = await makeGroups(2);
    await admin.from("group_members").insert([
      { user_id: anna.id, group_id: g1 },
      { user_id: bruno.id, group_id: g1 },
    ]);
    const { data: m1 } = await admin.from("missions").insert({ kind: "individual", title: "Approvata", points: 10 }).select("id").single();
    const { data: m2 } = await admin.from("missions").insert({ kind: "individual", title: "Attesa", points: 7, requires_photo: true }).select("id").single();
    const { data: a1 } = await admin.from("assignments").insert({ mission_id: m1!.id, user_id: anna.id }).select("id").single();
    const { data: a2 } = await admin.from("assignments").insert({ mission_id: m2!.id, user_id: anna.id }).select("id").single();
    await admin.from("submissions").insert({ assignment_id: a1!.id, submitted_by: anna.id });
    await admin.from("submissions").update({ status: "approved" }).eq("assignment_id", a1!.id);
    const path = `${anna.id}/proof.jpg`;
    const up = await admin.storage.from("proofs").upload(path, new Blob(["x"], { type: "image/jpeg" }), { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    await admin.from("submissions").insert({ assignment_id: a2!.id, submitted_by: anna.id, photo_path: path });
    await awardBonusCore(admin, [anna.id], 5);
    await admin.from("song_requests").insert({ user_id: anna.id, title: "Song", artist: "Band", played: true });

    const d = await loadGuestDetail(admin, host.client, anna.id);
    expect(d).not.toBeNull();
    expect(d!.id).toBe(anna.id);
    expect(d!.points).toEqual({ total: 15, missions: 10, bonus: 5, malus: 0, rank: 1 });
    expect(d!.malus).toEqual([]);
    expect(d!.bonuses).toHaveLength(1);
    expect(d!.bonuses[0]).toMatchObject({ points: 5, kind: "bonus" });
    await admin.from("bonus_points").insert({ user_id: anna.id, points: 7, kind: "balance" });
    const d2 = await loadGuestDetail(admin, host.client, anna.id);
    expect(d2!.bonuses.map((b) => b.kind).sort()).toEqual(["balance", "bonus"]);
    expect(d!.team?.id).toBe(g1);
    expect(d!.team?.teammates).toEqual(["bruno"]);
    expect(d!.groups).toHaveLength(2);
    expect(d!.phase).toBe("arrival");
    expect(d!.missions.individual).toHaveLength(2);
    expect(d!.photos).toHaveLength(1);
    expect(d!.photos[0]).toMatchObject({ status: "pending", missionTitle: "Attesa" });
    expect(d!.photos[0].url).toContain("token=");
    expect(d!.songs).toEqual([expect.objectContaining({ title: "Song", artist: "Band", played: true })]);
    expect(d!.pin).toMatch(/^\d{4}$/);
    expect(d!.faceId).toBe(false);
    expect(d!.pushEnabled).toBe(false);
    expect(d!.disabled).toBe(false);
    expect(d!.shuttle).toMatchObject({ out: false, back: false, boarded: false });
  });

  it("returns the pending submission id for the guest's own and team assignments only", async () => {
    const host = await createGuest("host", { host: true });
    const anna = await createGuest("anna");
    const bruno = await createGuest("bruno");
    const carla = await createGuest("carla");
    const [g1, g2] = await makeGroups(2);
    await admin.from("group_members").insert([
      { user_id: anna.id, group_id: g1 },
      { user_id: bruno.id, group_id: g1 },
      { user_id: carla.id, group_id: g2 },
    ]);
    const mk = async (kind: string, title: string) =>
      (await admin.from("missions").insert({ kind, title, points: 5, requires_photo: false }).select("id").single()).data!.id as number;
    const mi = await mk("individual", "Mia");
    const mg = await mk("group", "Squadra");
    const mc = await mk("individual", "Di Carla");
    const ins = async (row: Record<string, unknown>) =>
      (await admin.from("assignments").insert(row).select("id").single()).data!.id as number;
    const aMine = await ins({ mission_id: mi, user_id: anna.id });
    const aTeam = await ins({ mission_id: mg, group_id: g1 });
    const aCarla = await ins({ mission_id: mc, user_id: carla.id });
    const { data: s1 } = await admin.from("submissions").insert({ assignment_id: aMine, submitted_by: anna.id }).select("id").single();
    const { data: s2 } = await admin.from("submissions").insert({ assignment_id: aTeam, submitted_by: bruno.id }).select("id").single();
    await admin.from("submissions").insert({ assignment_id: aCarla, submitted_by: carla.id });

    const d = await loadGuestDetail(admin, host.client, anna.id);
    expect(d!.pendingSubmissionByAssignment).toEqual({ [aMine]: s1!.id, [aTeam]: s2!.id });
  });

  it("returns null for host, access user and unknown ids", async () => {
    const host = await createGuest("host", { host: true });
    const access = await createGuest("qr", { role: "access" });
    expect(await loadGuestDetail(admin, host.client, host.id)).toBeNull();
    expect(await loadGuestDetail(admin, host.client, access.id)).toBeNull();
    expect(await loadGuestDetail(admin, host.client, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("shows no team when the guest has none", async () => {
    const host = await createGuest("host", { host: true });
    const anna = await createGuest("anna");
    const d = await loadGuestDetail(admin, host.client, anna.id);
    expect(d!.team).toBeNull();
    expect(d!.points).toEqual({ total: 0, missions: 0, bonus: 0, malus: 0, rank: 1 });
  });
});

describe("loadGuestDetail malus penalties", () => {
  beforeEach(resetDb);

  it("lists penalties with the report title", async () => {
    const host = await createGuest("host", { host: true });
    const anna = await createGuest("anna");
    const bruno = await createGuest("bruno");
    await setPhase("missions");
    const { data: t } = await admin.from("malus_types").insert({ title: "Telefono a tavola", points: 10 }).select("id").single();
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t!.id });
    const { data: r } = await admin.from("malus_reports").select("id").single();
    await admin.rpc("review_malus", { p_report: r!.id, p_decision: "annul" });
    const d = await loadGuestDetail(admin, host.client, anna.id);
    expect(d!.malus).toEqual([]);
    expect(d!.malusPenalties).toMatchObject([{ points: 10, reason: "false_report", title: "Telefono a tavola" }]);
    expect((await loadGuestDetail(admin, host.client, bruno.id))!.malusPenalties).toEqual([]);
  });
});

describe("moveGuestToGroupCore", () => {
  beforeEach(resetDb);

  it("moves the guest in the arrival phase and stays single after a retry", async () => {
    const anna = await createGuest("anna");
    const [g1, g2] = await makeGroups(2);
    await admin.from("group_members").insert({ user_id: anna.id, group_id: g1 });
    expect(await moveGuestToGroupCore(admin, anna.id, g2)).toEqual({ error: null });
    expect(await memberships(anna.id)).toEqual([g2]);
    expect(await moveGuestToGroupCore(admin, anna.id, g2)).toEqual({ error: null });
    expect(await memberships(anna.id)).toEqual([g2]);
  });

  it("adds a membership for a guest with no team", async () => {
    const anna = await createGuest("anna");
    const [g1] = await makeGroups(1);
    expect(await moveGuestToGroupCore(admin, anna.id, g1)).toEqual({ error: null });
    expect(await memberships(anna.id)).toEqual([g1]);
  });

  it("is not allowed outside the arrival phase and changes nothing", async () => {
    const anna = await createGuest("anna");
    const [g1, g2] = await makeGroups(2);
    await admin.from("group_members").insert({ user_id: anna.id, group_id: g1 });
    for (const phase of ["missions", "finished"] as const) {
      await setPhase(phase);
      expect(await moveGuestToGroupCore(admin, anna.id, g2)).toEqual({ error: "not_allowed" });
      expect(await memberships(anna.id)).toEqual([g1]);
    }
  });

  it("not_found for a missing group, a disabled guest, a host and an access user", async () => {
    const anna = await createGuest("anna");
    const off = await createGuest("off");
    const host = await createGuest("host", { host: true });
    const access = await createGuest("qr", { role: "access" });
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", off.id);
    const [g1] = await makeGroups(1);
    expect(await moveGuestToGroupCore(admin, anna.id, g1 + 999)).toEqual({ error: "not_found" });
    for (const id of [off.id, host.id, access.id]) {
      expect(await moveGuestToGroupCore(admin, id, g1)).toEqual({ error: "not_found" });
      expect(await memberships(id)).toEqual([]);
    }
  });

  it("resolves /persona-random in the missions and photo captions", async () => {
    const host = await createGuest("host", { host: true });
    const anna = await createGuest("anna");
    const bruno = await createGuest("bruno");
    await setPhase("missions");
    const { data: m } = await admin
      .from("missions")
      .insert({ kind: "individual", title: "Selfie con /persona-random", points: 5 })
      .select("id")
      .single();
    const { data: a } = await admin
      .from("assignments")
      .insert({ mission_id: m!.id, user_id: anna.id, released_at: new Date().toISOString() })
      .select("id")
      .single();
    await admin.from("submissions").insert({ assignment_id: a!.id, submitted_by: anna.id, photo_path: `${anna.id}/x.jpg` });
    const d = await loadGuestDetail(admin, host.client, anna.id);
    const { data: p } = await admin.from("profiles").select("display_name, nickname").eq("id", bruno.id).single();
    const name = p!.nickname ?? p!.display_name;
    expect(d!.missions.individual[0].title).toBe(`Selfie con ${name}`);
    expect(d!.photos[0].missionTitle).toBe(`Selfie con ${name}`);
  });
});

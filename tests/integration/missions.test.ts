import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createGuestCore } from "@/lib/guests/manage";
import { loginWithNameCore } from "@/lib/auth/login";
import { upsertMissionCore } from "@/lib/missions/manage";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb, startMissionsNow } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
const uploadedProofs: string[] = [];

afterEach(async () => {
  if (uploadedProofs.length) await admin.storage.from("proofs").remove(uploadedProofs.splice(0));
});

/** Uploads a real proof file as the guest (the database requires it for photo missions). */
async function uploadProof(g: { id: string; client: SupabaseClient }): Promise<{ id: string; path: string }> {
  const id = crypto.randomUUID();
  const path = `${g.id}/${id}.jpg`;
  const up = await g.client.storage.from("proofs").upload(path, JPEG, { contentType: "image/jpeg" });
  if (up.error) throw up.error;
  uploadedProofs.push(path);
  return { id, path };
}

async function count(table: string): Promise<number> {
  const { count, error } = await admin
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

async function setup() {
  await createGuest("host", { host: true });
  const guests = [];
  for (let i = 0; i < 9; i++) guests.push(await createGuest(`guest${i}`));
  return guests;
}

describe("missions phase", () => {
  beforeEach(resetDb);

  it("start phase assigns everyone", async () => {
    const guests = await setup();
    const a = guests[0];
    const { data: spec } = await admin
      .from("missions")
      .insert({ kind: "specific", title: "Speciale", points: 20, target_user_id: a.id })
      .select("id")
      .single();

    const summary = await startMissionsNow();
    expect(summary.players).toBe(9);
    expect(summary.groups).toBe(2);

    const { data: settings } = await admin.from("event_settings").select("phase").single();
    expect(settings?.phase).toBe("missions");

    // Mandatory missions count toward the level: every guest reaches the same points.
    const totals: number[] = [];
    for (const g of guests) {
      const { data } = await admin
        .from("assignments")
        .select("id, missions!inner(kind, points)")
        .eq("user_id", g.id)
        .in("missions.kind", ["individual", "specific"]);
      expect(data!.length).toBeGreaterThan(0);
      totals.push(
        data!.reduce((sum, r) => sum + (r.missions as unknown as { points: number }).points, 0),
      );
    }
    expect(new Set(totals).size).toBe(1);
    const { data: aSpec } = await admin
      .from("assignments")
      .select("id")
      .eq("user_id", a.id)
      .eq("mission_id", spec!.id);
    expect(aSpec).toHaveLength(1);

    const { data: groups } = await admin.from("groups").select("id");
    expect(groups).toHaveLength(2);
    const { data: members } = await admin.from("group_members").select("user_id, group_id");
    expect(members).toHaveLength(9);
    expect(new Set(members!.map((m) => m.user_id)).size).toBe(9);
    const { data: host } = await admin.from("profiles").select("id").eq("login_name", "host").single();
    expect(members!.some((m) => m.user_id === host!.id)).toBe(false);
    for (const gr of groups!) {
      const { data } = await admin.from("assignments").select("id").eq("group_id", gr.id);
      expect(data).toHaveLength(2);
    }
  });

  it("start phase is idempotent", async () => {
    await setup();
    await startMissionsNow();
    const before = [await count("assignments"), await count("groups"), await count("group_members")];
    const again = await startMissionsNow();
    expect(again.assignments).toBe(0);
    expect([await count("assignments"), await count("groups"), await count("group_members")]).toEqual(
      before,
    );
  });

  it("late joiner gets plan rows and the smallest group", async () => {
    await setup();
    await startMissionsNow();
    const { data: members } = await admin.from("group_members").select("group_id");
    const sizes = new Map<number, number>();
    for (const m of members!) sizes.set(m.group_id, (sizes.get(m.group_id) ?? 0) + 1);
    const [smallest] = [...sizes.entries()].sort((x, y) => x[1] - y[1]);
    expect(smallest[1]).toBeLessThan(Math.max(...sizes.values()));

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

    // Added to the plan: individual rows at times still to come (released by the engine).
    const { data: indiv } = await admin
      .from("mission_plan")
      .select("id")
      .eq("user_id", res.userId)
      .eq("target", "user");
    expect(indiv).toHaveLength(3);
    const { data: gm } = await admin
      .from("group_members")
      .select("group_id")
      .eq("user_id", res.userId)
      .single();
    expect(gm?.group_id).toBe(smallest[0]);

    // The guest sees the group's assignments through RLS.
    const { data: visible } = await client.from("assignments").select("id, group_id");
    expect(visible!.filter((r) => r.group_id === smallest[0])).toHaveLength(2);
  });
});

describe("submissions", () => {
  beforeEach(resetDb);

  async function groupAssignment() {
    const guests = await setup();
    await startMissionsNow();
    const { data: members } = await admin.from("group_members").select("user_id, group_id");
    const gid = members![0].group_id;
    const [a, b] = members!.filter((m) => m.group_id === gid).map((m) => m.user_id);
    const ga = guests.find((g) => g.id === a)!;
    const gb = guests.find((g) => g.id === b)!;
    const { data: asg } = await admin
      .from("assignments")
      .select("id, mission_id")
      .eq("group_id", gid)
      .limit(1)
      .single();
    return { ga, gb, assignmentId: asg!.id as number, missionId: asg!.mission_id as number };
  }

  async function setMissionAutoApprove(missionId: number) {
    const { error } = await admin.from("missions").update({ auto_approve: true }).eq("id", missionId);
    if (error) throw error;
  }

  async function photoRow(g: Parameters<typeof uploadProof>[0], assignmentId: number) {
    const { id, path } = await uploadProof(g);
    return { id, assignment_id: assignmentId, submitted_by: g.id, photo_path: path };
  }

  it("group submission visible to all members", async () => {
    const { ga, gb, assignmentId } = await groupAssignment();
    const { error } = await ga.client
      .from("submissions")
      .insert(await photoRow(ga, assignmentId));
    expect(error).toBeNull();
    const { data } = await gb.client
      .from("submissions")
      .select("status")
      .eq("assignment_id", assignmentId);
    expect(data).toEqual([{ status: "pending" }]);
    const { error: dup } = await gb.client
      .from("submissions")
      .insert(await photoRow(gb, assignmentId));
    expect(dup?.code).toBe("23505");
  });

  it("auto approve marks submission approved", async () => {
    const { ga, assignmentId, missionId } = await groupAssignment();
    await setMissionAutoApprove(missionId);
    const { data, error } = await ga.client
      .from("submissions")
      .insert({ ...(await photoRow(ga, assignmentId)), status: "rejected" })
      .select("status, reviewed_at")
      .single();
    expect(error).toBeNull();
    expect(data?.status).toBe("approved");
    expect(data?.reviewed_at).not.toBeNull();
  });

  it("global auto approve no longer approves", async () => {
    const { ga, assignmentId } = await groupAssignment();
    await admin.from("event_settings").update({ auto_approve: true }).eq("id", 1);
    const { data, error } = await ga.client
      .from("submissions")
      .insert(await photoRow(ga, assignmentId))
      .select("status")
      .single();
    expect(error).toBeNull();
    expect(data?.status).toBe("pending");
  });

  it("turning mission auto approve on leaves pending proofs pending", async () => {
    const { ga, assignmentId, missionId } = await groupAssignment();
    const { error } = await ga.client
      .from("submissions")
      .insert(await photoRow(ga, assignmentId));
    expect(error).toBeNull();
    await setMissionAutoApprove(missionId);
    const { data } = await admin.from("submissions").select("status").eq("assignment_id", assignmentId);
    expect(data).toEqual([{ status: "pending" }]);
  });

  it("core returns the stored status: approved with auto approve", async () => {
    const { ga, assignmentId, missionId } = await groupAssignment();
    await setMissionAutoApprove(missionId);
    const { id } = await uploadProof(ga);
    expect(
      await createSubmissionCore(ga.client, ga.id, { id, assignmentId, photoPath: `${ga.id}/${id}.jpg` }),
    ).toEqual({ ok: true, status: "approved" });
  });

  it("core returns the stored status: pending without auto approve", async () => {
    const { ga, assignmentId } = await groupAssignment();
    const { id } = await uploadProof(ga);
    expect(
      await createSubmissionCore(ga.client, ga.id, { id, assignmentId, photoPath: `${ga.id}/${id}.jpg` }),
    ).toEqual({ ok: true, status: "pending" });
  });

  it("text mission requires a non-empty note and no photo", async () => {
    const { ga, assignmentId, missionId } = await groupAssignment();
    const { error: uErr } = await admin
      .from("missions")
      .update({ requires_photo: false, requires_text: true })
      .eq("id", missionId);
    if (uErr) throw uErr;
    const unknown = { ok: false, error: "unknown" };
    expect(await createSubmissionCore(ga.client, ga.id, { assignmentId, photoPath: null, note: "   " })).toEqual(unknown);
    expect(await createSubmissionCore(ga.client, ga.id, { assignmentId, photoPath: null, note: "a".repeat(501) })).toEqual(unknown);
    const id = crypto.randomUUID();
    expect(
      await createSubmissionCore(ga.client, ga.id, { id, assignmentId, photoPath: `${ga.id}/${id}.jpg`, note: "Giulia" }),
    ).toEqual(unknown);
    expect(
      await createSubmissionCore(ga.client, ga.id, { assignmentId, photoPath: null, note: "  Giulia  " }),
    ).toEqual({ ok: true, status: "pending" });
    const { data } = await admin.from("submissions").select("note, photo_path").eq("assignment_id", assignmentId);
    expect(data).toEqual([{ note: "Giulia", photo_path: null }]);
  });

  it("core treats a retry with the same submission id as success (lost response)", async () => {
    const { ga, gb, assignmentId, missionId } = await groupAssignment();
    await setMissionAutoApprove(missionId);
    const { id } = await uploadProof(ga);
    const input = { id, assignmentId, photoPath: `${ga.id}/${id}.jpg` };
    expect(await createSubmissionCore(ga.client, ga.id, input)).toEqual({ ok: true, status: "approved" });
    expect(await createSubmissionCore(ga.client, ga.id, input)).toEqual({ ok: true, status: "approved" });
    // A different id on the already-submitted assignment is still a duplicate, for anyone.
    const { id: id2 } = await uploadProof(ga);
    expect(
      await createSubmissionCore(ga.client, ga.id, { id: id2, assignmentId, photoPath: `${ga.id}/${id2}.jpg` }),
    ).toEqual({ ok: false, error: "already_submitted" });
    const { id: id3 } = await uploadProof(gb);
    expect(
      await createSubmissionCore(gb.client, gb.id, { id: id3, assignmentId, photoPath: `${gb.id}/${id3}.jpg` }),
    ).toEqual({ ok: false, error: "already_submitted" });
    const { count } = await admin
      .from("submissions")
      .select("*", { count: "exact", head: true })
      .eq("assignment_id", assignmentId);
    expect(count).toBe(1);
  });

  it("submission rejected when phase finished", async () => {
    const { ga, assignmentId } = await groupAssignment();
    const row = await photoRow(ga, assignmentId);
    await admin.from("event_settings").update({ phase: "finished" }).eq("id", 1);
    const { error } = await ga.client.from("submissions").insert(row);
    expect(error).not.toBeNull();
    const id = crypto.randomUUID();
    const res = await createSubmissionCore(ga.client, ga.id, {
      id,
      assignmentId,
      photoPath: `${ga.id}/${id}.jpg`,
    });
    expect(res).toEqual({ ok: false, error: "phase_closed" });
  });

  it("rejected submission allows resubmit", async () => {
    const { ga, gb, assignmentId } = await groupAssignment();
    const { data: first } = await ga.client
      .from("submissions")
      .insert(await photoRow(ga, assignmentId))
      .select("id")
      .single();
    await admin.from("submissions").update({ status: "rejected" }).eq("id", first!.id);
    const { error } = await gb.client
      .from("submissions")
      .insert(await photoRow(gb, assignmentId));
    expect(error).toBeNull();
  });

  it("core validates photo path and maps duplicates", async () => {
    const { ga, gb, assignmentId } = await groupAssignment();
    const { id } = await uploadProof(ga);
    // wrong path (another user's folder)
    expect(
      await createSubmissionCore(ga.client, ga.id, {
        id,
        assignmentId,
        photoPath: `${gb.id}/${id}.jpg`,
      }),
    ).toEqual({ ok: false, error: "unknown" });
    // missing photo for a photo mission
    expect(await createSubmissionCore(ga.client, ga.id, { assignmentId, photoPath: null })).toEqual({
      ok: false,
      error: "unknown",
    });
    expect(
      await createSubmissionCore(ga.client, ga.id, { id, assignmentId, photoPath: `${ga.id}/${id}.jpg` }),
    ).toEqual({ ok: true, status: "pending" });
    const { id: id2 } = await uploadProof(gb);
    expect(
      await createSubmissionCore(gb.client, gb.id, {
        id: id2,
        assignmentId,
        photoPath: `${gb.id}/${id2}.jpg`,
      }),
    ).toEqual({ ok: false, error: "already_submitted" });
  });
});

describe("host mission management", () => {
  beforeEach(resetDb);

  it("host creates specific mission after start and target sees it", async () => {
    const guests = await setup();
    const [a, b] = guests;
    await startMissionsNow();
    const res = await upsertMissionCore(admin, {
      kind: "specific",
      title: "Per A",
      description: "",
      points: 30,
      requiresPhoto: true,
      targetUserId: a.id,
      active: true,
    });
    expect(res.ok).toBe(true);
    const seesA = await a.client.from("assignments").select("id, missions!inner(title)").eq("missions.title", "Per A");
    expect(seesA.data).toHaveLength(1);
    const seesB = await b.client.from("assignments").select("id, missions!inner(title)").eq("missions.title", "Per A");
    expect(seesB.data).toHaveLength(0);
  });

  it("core validates input", async () => {
    const base = { kind: "individual" as const, title: "x", description: "", points: 5, requiresPhoto: true, active: true };
    expect(await upsertMissionCore(admin, { ...base, title: "  " })).toEqual({ ok: false, error: "invalid" });
    expect(await upsertMissionCore(admin, { ...base, points: 0 })).toEqual({ ok: false, error: "invalid" });
    expect(await upsertMissionCore(admin, { ...base, kind: "specific" })).toEqual({ ok: false, error: "invalid" });
  });

  it("saves requires_text and rejects photo+text together", async () => {
    const base = { kind: "individual" as const, title: "Testo", description: "", points: 5, active: true };
    const ok = await upsertMissionCore(admin, { ...base, requiresPhoto: false, requiresText: true });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const { data } = await admin.from("missions").select("requires_text, requires_photo").eq("id", ok.id).single();
    expect(data).toEqual({ requires_text: true, requires_photo: false });
    expect(await upsertMissionCore(admin, { ...base, requiresPhoto: true, requiresText: true })).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it("saves difficulty, defaults to 1 and rejects out of range", async () => {
    const base = { kind: "individual" as const, title: "Diff", description: "", points: 5, requiresPhoto: true, active: true };
    const read = async (id: number) =>
      (await admin.from("missions").select("difficulty").eq("id", id).single()).data?.difficulty;
    const def = await upsertMissionCore(admin, base);
    expect(def.ok).toBe(true);
    if (!def.ok) return;
    expect(await read(def.id)).toBe(1);
    const hard = await upsertMissionCore(admin, { ...base, difficulty: 3 });
    expect(hard.ok).toBe(true);
    if (!hard.ok) return;
    expect(await read(hard.id)).toBe(3);
    expect(await upsertMissionCore(admin, { ...base, id: def.id, difficulty: 2 })).toEqual({ ok: true, id: def.id });
    expect(await read(def.id)).toBe(2);
    expect(await upsertMissionCore(admin, { ...base, id: def.id })).toEqual({ ok: true, id: def.id });
    expect(await read(def.id)).toBe(2);
    for (const difficulty of [0, 4, 2.5]) {
      expect(await upsertMissionCore(admin, { ...base, difficulty })).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("db refuses a mission with both proof kinds", async () => {
    const res = await upsertMissionCore(admin, {
      kind: "individual",
      title: "Doppia",
      description: "",
      points: 5,
      requiresPhoto: true,
      active: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { error } = await admin.from("missions").update({ requires_photo: true, requires_text: true }).eq("id", res.id);
    expect(error).not.toBeNull();
  });

  it("missions default to requires_text false", async () => {
    const res = await upsertMissionCore(admin, {
      kind: "individual",
      title: "Default",
      description: "",
      points: 5,
      requiresPhoto: true,
      active: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { data } = await admin.from("missions").select("requires_text").eq("id", res.id).single();
    expect(data?.requires_text).toBe(false);
  });

  describe("auto approve", () => {
    const individual = {
      kind: "individual" as const,
      title: "Auto",
      description: "",
      points: 5,
      requiresPhoto: true,
      active: true,
    };
    async function autoApproveOf(id: number): Promise<boolean> {
      const { data, error } = await admin.from("missions").select("auto_approve").eq("id", id).single();
      if (error) throw error;
      return data.auto_approve as boolean;
    }

    it("stores auto approve on create and keeps it when omitted on update", async () => {
      const res = await upsertMissionCore(admin, { ...individual, autoApprove: true });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(await autoApproveOf(res.id)).toBe(true);
      expect((await upsertMissionCore(admin, { ...individual, id: res.id, title: "Auto 2" })).ok).toBe(true);
      expect(await autoApproveOf(res.id)).toBe(true);
      await upsertMissionCore(admin, { ...individual, id: res.id, autoApprove: false });
      expect(await autoApproveOf(res.id)).toBe(false);
    });

    it("new mission defaults to manual approval", async () => {
      const res = await upsertMissionCore(admin, individual);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(await autoApproveOf(res.id)).toBe(false);
    });

    it("duel never stores auto approve", async () => {
      const res = await upsertMissionCore(admin, {
        ...individual,
        kind: "duel",
        requiresPhoto: false,
        recipients: "all",
        autoApprove: true,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(await autoApproveOf(res.id)).toBe(false);
    });

    it("rejects a non-boolean auto approve", async () => {
      expect(await upsertMissionCore(admin, { ...individual, autoApprove: "yes" as never })).toEqual({
        ok: false,
        error: "invalid",
      });
    });

    it("a host client can save auto approve", async () => {
      const host = await createGuest("hostAA", { host: true });
      const res = await upsertMissionCore(host.client, { ...individual, autoApprove: true });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(await autoApproveOf(res.id)).toBe(true);
    });
  });

  it("upsert accepts duel missions", async () => {
    await setup();
    const duel = {
      kind: "duel" as const,
      title: "Sfida",
      description: "",
      points: 10,
      requiresPhoto: false,
      active: true,
      recipients: "random" as const,
      randomCount: 2,
    };
    const res = await upsertMissionCore(admin, duel);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { data: row } = await admin
      .from("missions")
      .select("kind, recipients, random_count, target_user_id")
      .eq("id", res.id)
      .single();
    expect(row).toEqual({ kind: "duel", recipients: "random", random_count: 2, target_user_id: null });
    const { data: u } = await admin.from("profiles").select("id").limit(1).single();
    expect(await upsertMissionCore(admin, { ...duel, targetUserId: u!.id })).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it("host can read any proof", async () => {
    const [a, b] = await setup();
    const host = await createGuest("host2", { host: true });
    const path = `${a.id}/${crypto.randomUUID()}.jpg`;
    const up = await a.client.storage
      .from("proofs")
      .upload(path, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }));
    expect(up.error).toBeNull();
    const signed = await host.client.storage.from("proofs").createSignedUrl(path, 3600);
    expect(signed.error).toBeNull();
    expect(signed.data?.signedUrl).toContain("token=");
    const dl = await b.client.storage.from("proofs").download(path);
    expect(dl.error).not.toBeNull();
  });
});

describe("final-review fixes", () => {
  beforeEach(resetDb);

  it("inactive missions cannot be submitted", async () => {
    const guests = await setup();
    const a = guests[0];
    await startMissionsNow();
    const { data: asg } = await admin
      .from("assignments")
      .select("id, mission_id")
      .eq("user_id", a.id)
      .limit(1)
      .single();
    await admin.from("missions").update({ active: false, requires_photo: false }).eq("id", asg!.mission_id);
    const res = await createSubmissionCore(a.client, a.id, { assignmentId: asg!.id, photoPath: null });
    expect(res).toEqual({ ok: false, error: "inactive" });
  });

  const specific = (target: string, id?: number) => ({
    id,
    kind: "specific" as const,
    title: "Per qualcuno",
    description: "",
    points: 10,
    requiresPhoto: false,
    targetUserId: target,
    active: true,
  });

  it("changing a specific mission's target drops the old unsubmitted assignment", async () => {
    const [a, b] = await setup();
    await startMissionsNow();
    const res = await upsertMissionCore(admin, specific(a.id));
    if (!res.ok) throw new Error("upsert failed");
    await upsertMissionCore(admin, specific(b.id, res.id));
    const { data } = await admin.from("assignments").select("user_id").eq("mission_id", res.id);
    expect(data?.map((r) => r.user_id)).toEqual([b.id]);
  });

  it("changing the target keeps the old assignment when it has submissions", async () => {
    const [a, b] = await setup();
    await startMissionsNow();
    const res = await upsertMissionCore(admin, specific(a.id));
    if (!res.ok) throw new Error("upsert failed");
    const { data: asg } = await admin
      .from("assignments")
      .select("id")
      .eq("mission_id", res.id)
      .eq("user_id", a.id)
      .single();
    const sub = await createSubmissionCore(a.client, a.id, { assignmentId: asg!.id, photoPath: null });
    expect(sub.ok).toBe(true);
    await upsertMissionCore(admin, specific(b.id, res.id));
    const { data } = await admin.from("assignments").select("user_id").eq("mission_id", res.id);
    expect(data?.map((r) => r.user_id).sort()).toEqual([a.id, b.id].sort());
  });

  it("database length and format checks", async () => {
    const [a] = await setup();
    const song = (f: Record<string, unknown>) =>
      a.client.from("song_requests").insert({ user_id: a.id, title: "t", artist: "x", ...f });
    expect((await song({ title: "x".repeat(121) })).error).not.toBeNull();
    expect((await song({ artist: "x".repeat(121) })).error).not.toBeNull();
    expect((await song({ artist: null })).error).toBeNull();
    expect((await song({ link: "https://example.com/ok" })).error).not.toBeNull();

    expect((await admin.from("profiles").update({ display_name: "   " }).eq("id", a.id)).error).not.toBeNull();
    expect(
      (await admin.from("profiles").update({ display_name: "x".repeat(41) }).eq("id", a.id)).error,
    ).not.toBeNull();
  });

  it("proofs bucket limits size and type", async () => {
    const { data } = await admin.storage.getBucket("proofs");
    expect(data?.file_size_limit).toBe(5242880);
    expect(data?.allowed_mime_types).toEqual(["image/jpeg"]);
  });

  it("guests cannot insert push subscriptions directly", async () => {
    const [a] = await setup();
    const { error } = await a.client
      .from("push_subscriptions")
      .insert({ user_id: a.id, endpoint: "https://push.example/x", p256dh: "k", auth: "a" });
    expect(error).not.toBeNull();
  });
});

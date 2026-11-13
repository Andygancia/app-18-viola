import { beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/credentials";
import { registerGuestCore } from "@/lib/auth/register";
import { upsertMissionCore } from "@/lib/missions/manage";
import { startMissionsPhase } from "@/lib/missions/phase";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb } from "./helpers";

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

    const summary = await startMissionsPhase(admin);
    expect(summary.players).toBe(9);
    expect(summary.groups).toBe(2);

    const { data: settings } = await admin.from("event_settings").select("phase").single();
    expect(settings?.phase).toBe("missions");

    for (const g of guests) {
      const { data } = await admin
        .from("assignments")
        .select("id, missions!inner(kind)")
        .eq("user_id", g.id)
        .eq("missions.kind", "individual");
      expect(data).toHaveLength(3);
    }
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
    const { data: host } = await admin.from("profiles").select("id").eq("username", "host").single();
    expect(members!.some((m) => m.user_id === host!.id)).toBe(false);
    for (const gr of groups!) {
      const { data } = await admin.from("assignments").select("id").eq("group_id", gr.id);
      expect(data).toHaveLength(2);
    }
  });

  it("start phase is idempotent", async () => {
    await setup();
    await startMissionsPhase(admin);
    const before = [await count("assignments"), await count("groups"), await count("group_members")];
    const again = await startMissionsPhase(admin);
    expect(again.assignments).toBe(0);
    expect([await count("assignments"), await count("groups"), await count("group_members")]).toEqual(
      before,
    );
  });

  it("late joiner gets missions and smallest group", async () => {
    await setup();
    await startMissionsPhase(admin);
    const { data: members } = await admin.from("group_members").select("group_id");
    const sizes = new Map<number, number>();
    for (const m of members!) sizes.set(m.group_id, (sizes.get(m.group_id) ?? 0) + 1);
    const [smallest] = [...sizes.entries()].sort((x, y) => x[1] - y[1]);
    expect(smallest[1]).toBeLessThan(Math.max(...sizes.values()));

    const res = await registerGuestCore(admin, {
      code: "FESTA2026",
      displayName: "Tardivo",
      username: "tardivo",
      pin: "123456",
    });
    if (!res.ok) throw new Error("registration failed");

    const { data: indiv } = await admin
      .from("assignments")
      .select("id, missions!inner(kind)")
      .eq("user_id", res.userId)
      .eq("missions.kind", "individual");
    expect(indiv).toHaveLength(3);
    const { data: gm } = await admin
      .from("group_members")
      .select("group_id")
      .eq("user_id", res.userId)
      .single();
    expect(gm?.group_id).toBe(smallest[0]);

    // The guest sees the group's assignments through RLS.
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient(
      process.env.SUPABASE_TEST_URL!,
      process.env.SUPABASE_TEST_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    await client.auth.signInWithPassword({ email: usernameToEmail("tardivo"), password: "123456" });
    const { data: visible } = await client.from("assignments").select("id, group_id");
    expect(visible!.filter((r) => r.group_id === smallest[0])).toHaveLength(2);
  });
});

describe("submissions", () => {
  beforeEach(resetDb);

  async function groupAssignment() {
    const guests = await setup();
    await startMissionsPhase(admin);
    const { data: members } = await admin.from("group_members").select("user_id, group_id");
    const gid = members![0].group_id;
    const [a, b] = members!.filter((m) => m.group_id === gid).map((m) => m.user_id);
    const ga = guests.find((g) => g.id === a)!;
    const gb = guests.find((g) => g.id === b)!;
    const { data: asg } = await admin
      .from("assignments")
      .select("id")
      .eq("group_id", gid)
      .limit(1)
      .single();
    return { ga, gb, assignmentId: asg!.id as number };
  }

  it("group submission visible to all members", async () => {
    const { ga, gb, assignmentId } = await groupAssignment();
    const { error } = await ga.client
      .from("submissions")
      .insert({ assignment_id: assignmentId, submitted_by: ga.id });
    expect(error).toBeNull();
    const { data } = await gb.client
      .from("submissions")
      .select("status")
      .eq("assignment_id", assignmentId);
    expect(data).toEqual([{ status: "pending" }]);
    const { error: dup } = await gb.client
      .from("submissions")
      .insert({ assignment_id: assignmentId, submitted_by: gb.id });
    expect(dup?.code).toBe("23505");
  });

  it("auto approve marks submission approved", async () => {
    const { ga, assignmentId } = await groupAssignment();
    await admin.from("event_settings").update({ auto_approve: true }).eq("id", 1);
    const { data, error } = await ga.client
      .from("submissions")
      .insert({ assignment_id: assignmentId, submitted_by: ga.id, status: "rejected" })
      .select("status, reviewed_at")
      .single();
    expect(error).toBeNull();
    expect(data?.status).toBe("approved");
    expect(data?.reviewed_at).not.toBeNull();
  });

  it("submission rejected when phase finished", async () => {
    const { ga, assignmentId } = await groupAssignment();
    await admin.from("event_settings").update({ phase: "finished" }).eq("id", 1);
    const { error } = await ga.client
      .from("submissions")
      .insert({ assignment_id: assignmentId, submitted_by: ga.id });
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
      .insert({ assignment_id: assignmentId, submitted_by: ga.id })
      .select("id")
      .single();
    await admin.from("submissions").update({ status: "rejected" }).eq("id", first!.id);
    const { error } = await gb.client
      .from("submissions")
      .insert({ assignment_id: assignmentId, submitted_by: gb.id });
    expect(error).toBeNull();
  });

  it("core validates photo path and maps duplicates", async () => {
    const { ga, gb, assignmentId } = await groupAssignment();
    const id = crypto.randomUUID();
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
    ).toEqual({ ok: true });
    const id2 = crypto.randomUUID();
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
    await startMissionsPhase(admin);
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

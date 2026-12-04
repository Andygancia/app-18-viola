import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

type Guest = Awaited<ReturnType<typeof createGuest>>;

const uploaded: string[] = [];

async function mission(extra: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "Prova", points: 10, ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function assign(missionId: number, userId: string): Promise<number> {
  const { data, error } = await admin
    .from("assignments")
    .insert({ mission_id: missionId, user_id: userId, released_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function tryInsert(g: Guest, row: Record<string, unknown>) {
  return g.client.from("submissions").insert({ submitted_by: g.id, ...row }).select("id").maybeSingle();
}

describe("proof check trigger", () => {
  let g: Guest;
  beforeEach(async () => {
    await resetDb();
    await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    await createGuest("host pc", { host: true });
    g = await createGuest("gina pc");
  });
  afterEach(async () => {
    if (uploaded.length) await admin.storage.from("proofs").remove(uploaded.splice(0));
  });

  it("photo mission: null, foreign path, missing file are refused; real file is accepted", async () => {
    const a = await assign(await mission({ requires_photo: true }), g.id);
    const id = randomUUID();
    expect((await tryInsert(g, { assignment_id: a, id, photo_path: null })).error?.message).toMatch(/invalid_proof/);
    expect(
      (await tryInsert(g, { assignment_id: a, id, photo_path: `${randomUUID()}/${id}.jpg` })).error?.message,
    ).toMatch(/invalid_proof/);
    const path = `${g.id}/${id}.jpg`;
    expect((await tryInsert(g, { assignment_id: a, id, photo_path: path })).error?.message).toMatch(/invalid_proof/);
    const up = await g.client.storage.from("proofs").upload(path, JPEG, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    uploaded.push(path);
    const ok = await tryInsert(g, { assignment_id: a, id, photo_path: path });
    expect(ok.error).toBeNull();
    expect(ok.data?.id).toBe(id);
  });

  it("text mission: photo or blank note refused, real note accepted", async () => {
    const a = await assign(await mission({ requires_photo: false, requires_text: true }), g.id);
    const id = randomUUID();
    expect(
      (await tryInsert(g, { assignment_id: a, id, photo_path: `${g.id}/${id}.jpg`, note: "fatto" })).error?.message,
    ).toMatch(/invalid_proof/);
    expect((await tryInsert(g, { assignment_id: a, id, note: "   " })).error?.message).toMatch(/invalid_proof/);
    expect((await tryInsert(g, { assignment_id: a, id, note: "fatto" })).error).toBeNull();
  });

  it("no-proof mission: photo refused, null accepted", async () => {
    const a = await assign(await mission({ requires_photo: false, requires_text: false }), g.id);
    const id = randomUUID();
    expect(
      (await tryInsert(g, { assignment_id: a, id, photo_path: `${g.id}/${id}.jpg` })).error?.message,
    ).toMatch(/invalid_proof/);
    expect((await tryInsert(g, { assignment_id: a, id, photo_path: null })).error).toBeNull();
  });

  it("inactive mission is refused", async () => {
    const a = await assign(await mission({ requires_photo: false, active: false }), g.id);
    expect((await tryInsert(g, { assignment_id: a })).error?.message).toMatch(/inactive/);
  });

  it("auto-approve photo mission without photo gives no points", async () => {
    const a = await assign(await mission({ requires_photo: true, auto_approve: true }), g.id);
    expect((await tryInsert(g, { assignment_id: a, photo_path: null })).error?.message).toMatch(/invalid_proof/);
    const { data } = await admin.from("submissions").select("id").eq("assignment_id", a);
    expect(data).toHaveLength(0);
  });

  it("guest-supplied mission_title and author_label are stored as null", async () => {
    const a = await assign(await mission({ requires_photo: false }), g.id);
    const res = await tryInsert(g, { assignment_id: a, mission_title: "falso", author_label: "Falso" });
    expect(res.error).toBeNull();
    const { data } = await admin.from("submissions").select("mission_title, author_label").eq("assignment_id", a).single();
    expect(data).toEqual({ mission_title: null, author_label: null });
  });

  it("start_vote still works on a vote mission", async () => {
    await createGuest("paolo pc");
    const a = await assign(await mission({ title: "Braccio di ferro /votazione", requires_photo: false }), g.id);
    const { data, error } = await g.client.rpc("start_vote", { p_assignment: a });
    expect(error).toBeNull();
    expect(data).toBe("ok");
  });

  it("service-role insert with an odd shape is not blocked", async () => {
    const a = await assign(await mission({ requires_photo: true }), g.id);
    const { error } = await admin
      .from("submissions")
      .insert({ assignment_id: a, submitted_by: g.id, photo_path: null, mission_title: "sistema" });
    expect(error).toBeNull();
  });
});

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { deleteProofCore } from "@/lib/missions/delete-proof";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

async function setup() {
  const host = await createGuest("host del", { host: true });
  const g = await createGuest("gina del");
  await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
  const { data: m } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "Foto rossa", points: 10 })
    .select("id")
    .single();
  const { data: asg } = await admin
    .from("assignments")
    .insert({ mission_id: m!.id, user_id: g.id })
    .select("id")
    .single();
  return { host, g, assignmentId: asg!.id as number };
}

async function submitWithPhoto(g: Awaited<ReturnType<typeof createGuest>>, assignmentId: number) {
  const id = randomUUID();
  const path = `${g.id}/${id}.jpg`;
  const up = await g.client.storage.from("proofs").upload(path, JPEG, { contentType: "image/jpeg" });
  expect(up.error).toBeNull();
  const res = await createSubmissionCore(g.client, g.id, { id, assignmentId, photoPath: path });
  expect(res.ok).toBe(true);
  return { id, path };
}

async function points(host: Awaited<ReturnType<typeof createGuest>>, userId: string) {
  const { data } = await host.client.rpc("leaderboard");
  return ((data ?? []) as { user_id: string; points: number }[]).find((r) => r.user_id === userId)?.points;
}

describe("deleteProofCore", () => {
  beforeEach(resetDb);

  it("removes the submission, its photo and the points, and the mission can be redone", async () => {
    const { host, g, assignmentId } = await setup();
    const { id, path } = await submitWithPhoto(g, assignmentId);
    await admin.from("submissions").update({ status: "approved" }).eq("id", id);
    expect(await points(host, g.id)).toBe(10);

    expect(await deleteProofCore(admin, id)).toEqual({ ok: true });

    const { data: rows } = await admin.from("submissions").select("id").eq("id", id);
    expect(rows).toEqual([]);
    const { data: files } = await admin.storage.from("proofs").list(g.id);
    expect((files ?? []).map((f) => `${g.id}/${f.name}`)).not.toContain(path);
    expect(await points(host, g.id)).toBe(0);

    await submitWithPhoto(g, assignmentId); // same assignment, new proof
  });

  it("unknown submission gives not_found", async () => {
    expect(await deleteProofCore(admin, randomUUID())).toEqual({ ok: false, error: "not_found" });
  });

  it("after the deadline the mission cannot be redone", async () => {
    const { g, assignmentId } = await setup();
    const { id } = await submitWithPhoto(g, assignmentId);
    await admin
      .from("assignments")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", assignmentId);
    expect(await deleteProofCore(admin, id)).toEqual({ ok: true });
    const again = await createSubmissionCore(g.client, g.id, { assignmentId, photoPath: null });
    expect(again).toEqual({ ok: false, error: "expired" });
  });
});

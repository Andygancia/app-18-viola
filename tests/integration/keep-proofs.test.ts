import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deleteGuestCore } from "@/lib/guests/manage";
import { deleteProofCore } from "@/lib/missions/delete-proof";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

type Guest = Awaited<ReturnType<typeof createGuest>>;

const uploaded: { bucket: string; path: string }[] = [];

async function mission(kind: "individual" | "group", title: string, points: number) {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind, title, points })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function submitWithPhoto(g: Guest, assignmentId: number) {
  const id = randomUUID();
  const path = `${g.id}/${id}.jpg`;
  const up = await g.client.storage.from("proofs").upload(path, JPEG, { contentType: "image/jpeg" });
  expect(up.error).toBeNull();
  uploaded.push({ bucket: "proofs", path });
  const res = await createSubmissionCore(g.client, g.id, { id, assignmentId, photoPath: path });
  expect(res.ok).toBe(true);
  await admin.from("submissions").update({ status: "approved" }).eq("id", id);
  return { id, path };
}

async function fileExists(bucket: string, path: string): Promise<boolean> {
  const [folder, name] = path.split("/");
  const { data, error } = await admin.storage.from(bucket).list(folder);
  if (error) throw error;
  return (data ?? []).some((f) => f.name === name);
}

async function leaderboard(host: Guest) {
  const { data, error } = await host.client.rpc("leaderboard");
  if (error) throw error;
  return (data ?? []) as { user_id: string; points: number }[];
}

async function setup() {
  const host = await createGuest("host keep", { host: true });
  const g = await createGuest("gina keep");
  await admin.from("profiles").update({ nickname: "Ginetta" }).eq("id", g.id);
  await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
  return { host, g };
}

describe("proofs survive guest deletion", () => {
  beforeEach(resetDb);
  afterEach(async () => {
    for (const bucket of ["proofs", "avatars"]) {
      const paths = uploaded.filter((u) => u.bucket === bucket).map((u) => u.path);
      if (paths.length) await admin.storage.from(bucket).remove(paths);
    }
    uploaded.splice(0);
  });

  it("deleting a guest keeps their individual proof row and file, with snapshot title and label, and removes their points", async () => {
    const { host, g } = await setup();
    const m = await mission("individual", "Foto col cane", 10);
    const { data: asg } = await admin
      .from("assignments")
      .insert({ mission_id: m, user_id: g.id })
      .select("id")
      .single();
    const { id, path } = await submitWithPhoto(g, asg!.id as number);
    expect((await leaderboard(host)).find((r) => r.user_id === g.id)?.points).toBe(10);

    await deleteGuestCore(admin, g.id);

    const { data: row, error } = await admin
      .from("submissions")
      .select("assignment_id, submitted_by, photo_path, mission_title, author_label")
      .eq("id", id)
      .maybeSingle();
    expect(error).toBeNull();
    expect(row).toEqual({
      assignment_id: null,
      submitted_by: null,
      photo_path: path,
      mission_title: "Foto col cane",
      author_label: "gina keep (Ginetta)",
    });
    expect(await fileExists("proofs", path)).toBe(true);

    // Host pages: Foto lists the orphan (left-joined embed), Revisione filters it out.
    const { data: photos } = await host.client
      .from("submissions")
      .select("id, mission_title, author_label, assignments(group_id, missions(title))")
      .not("photo_path", "is", null);
    expect(photos).toEqual([
      { id, mission_title: "Foto col cane", author_label: "gina keep (Ginetta)", assignments: null },
    ]);
    const { data: review } = await host.client
      .from("submissions")
      .select("id")
      .not("assignment_id", "is", null);
    expect(review).toEqual([]);

    const board = await leaderboard(host);
    expect(board.find((r) => r.user_id === g.id)).toBeUndefined();
    expect(board.reduce((s, r) => s + r.points, 0)).toBe(0);
  });

  it("deleting a guest keeps a group proof they submitted and the team keeps the points", async () => {
    const { host, g } = await setup();
    const mate = await createGuest("marco keep");
    const { data: group } = await admin.from("groups").insert({ name: "Squadra 1" }).select("id").single();
    await admin.from("group_members").insert([
      { group_id: group!.id, user_id: g.id },
      { group_id: group!.id, user_id: mate.id },
    ]);
    const m = await mission("group", "Piramide umana", 20);
    const { data: asg } = await admin
      .from("assignments")
      .insert({ mission_id: m, group_id: group!.id })
      .select("id")
      .single();
    const { id, path } = await submitWithPhoto(g, asg!.id as number);

    await deleteGuestCore(admin, g.id);

    const { data: row } = await admin
      .from("submissions")
      .select("assignment_id, submitted_by, status, mission_title, author_label")
      .eq("id", id)
      .maybeSingle();
    expect(row).toEqual({
      assignment_id: asg!.id,
      submitted_by: null,
      status: "approved",
      mission_title: "Piramide umana",
      author_label: "gina keep (Ginetta)",
    });
    expect(await fileExists("proofs", path)).toBe(true);
    expect((await leaderboard(host)).find((r) => r.user_id === mate.id)?.points).toBe(20);
  });

  it("a pending orphaned proof is not counted as da revisionare", async () => {
    const { host, g } = await setup();
    const m = await mission("individual", "Solo nota", 5);
    await admin.from("missions").update({ requires_photo: false }).eq("id", m);
    const { data: asg } = await admin
      .from("assignments")
      .insert({ mission_id: m, user_id: g.id })
      .select("id")
      .single();
    const res = await createSubmissionCore(g.client, g.id, {
      assignmentId: asg!.id as number,
      photoPath: null,
      note: "fatto!",
    });
    expect(res.ok).toBe(true);
    // Same query as the nav badge (PendingCount) and the Fasi page counter.
    const pendingCount = async () => {
      const { count, error } = await host.client
        .from("submissions")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .not("assignment_id", "is", null);
      expect(error).toBeNull();
      return count;
    };
    expect(await pendingCount()).toBe(1);

    await deleteGuestCore(admin, g.id);

    const { count: all } = await admin
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    expect(all).toBe(1); // the orphan is kept...
    expect(await pendingCount()).toBe(0); // ...but not counted
  });

  it("deleting a guest removes their avatar file", async () => {
    const { g } = await setup();
    const other = await createGuest("olga keep");
    const own = `${g.id}/${randomUUID()}.jpg`;
    const theirs = `${other.id}/${randomUUID()}.jpg`;
    expect((await g.client.storage.from("avatars").upload(own, JPEG, { contentType: "image/jpeg" })).error).toBeNull();
    expect(
      (await other.client.storage.from("avatars").upload(theirs, JPEG, { contentType: "image/jpeg" })).error,
    ).toBeNull();
    uploaded.push({ bucket: "avatars", path: own }, { bucket: "avatars", path: theirs });
    await admin.from("profiles").update({ avatar_path: own }).eq("id", g.id);

    await deleteGuestCore(admin, g.id);

    expect(await fileExists("avatars", own)).toBe(false);
    expect(await fileExists("avatars", theirs)).toBe(true);
  });

  it("deleteProofCore deletes an orphaned proof and its file", async () => {
    const { g } = await setup();
    const m = await mission("individual", "Brindisi", 5);
    const { data: asg } = await admin
      .from("assignments")
      .insert({ mission_id: m, user_id: g.id })
      .select("id")
      .single();
    const { id, path } = await submitWithPhoto(g, asg!.id as number);
    await deleteGuestCore(admin, g.id);

    expect(await deleteProofCore(admin, id)).toEqual({ ok: true });

    const { data: rows } = await admin.from("submissions").select("id").eq("id", id);
    expect(rows).toEqual([]);
    expect(await fileExists("proofs", path)).toBe(false);
  });
});

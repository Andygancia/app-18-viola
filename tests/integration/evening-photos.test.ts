import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { removeEveningPhotos } from "../../src/lib/evenings/photos";
import { resetEveningCore } from "../../src/lib/evenings/reset";
import { saveEveningCore } from "../../src/lib/evenings/save";
import { createSubmissionCore } from "../../src/lib/missions/submit";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
type Guest = Awaited<ReturnType<typeof createGuest>>;

async function proof(g: Guest, title: string, status: "pending" | "approved" | "rejected") {
  const { data: m } = await admin
    .from("missions")
    .insert({ kind: "individual", title, points: 10 })
    .select("id")
    .single();
  const { data: asg } = await admin
    .from("assignments")
    .insert({ mission_id: m!.id, user_id: g.id })
    .select("id")
    .single();
  const id = randomUUID();
  const path = `${g.id}/${id}.jpg`;
  const up = await g.client.storage.from("proofs").upload(path, JPEG, { contentType: "image/jpeg" });
  expect(up.error).toBeNull();
  const res = await createSubmissionCore(g.client, g.id, { id, assignmentId: asg!.id, photoPath: path });
  expect(res.ok).toBe(true);
  if (status !== "pending") {
    const { error } = await admin.from("submissions").update({ status }).eq("id", id);
    expect(error).toBeNull();
  }
  return { id, path };
}

async function archivedFiles(eveningId: number): Promise<string[]> {
  const { data } = await admin.storage.from("evening_photos").list(String(eveningId));
  return (data ?? []).map((f) => f.name).sort();
}

describe("saved evening photos", () => {
  beforeEach(async () => {
    await resetDb();
    // resetDb restarts the evening ids: drop files left in the archive bucket by earlier tests.
    const { data: folders } = await admin.storage.from("evening_photos").list("", { limit: 1000 });
    for (const f of folders ?? []) {
      const { data: files } = await admin.storage.from("evening_photos").list(f.name, { limit: 1000 });
      const paths = (files ?? []).map((x) => `${f.name}/${x.name}`);
      if (paths.length) await admin.storage.from("evening_photos").remove(paths);
    }
    await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
  });

  it("save copies every proof photo, rejected included, with its description", async () => {
    const host = await createGuest("Host", { host: true });
    const g = await createGuest("Gina");
    await admin.from("profiles").update({ nickname: "Gigi" }).eq("id", g.id);
    const a = await proof(g, "Foto rossa", "approved");
    const p = await proof(g, "Foto blu", "pending");
    const r = await proof(g, "Foto verde", "rejected");

    const res = await saveEveningCore(host.client, { name: "Festa", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");
    expect(res.photos).toBe(3);
    expect(res.photosMissing).toBe(0);

    const { data } = await admin
      .from("saved_evening_photos")
      .select("photo_path, mission, who, status")
      .eq("evening_id", res.id)
      .order("mission");
    expect(data).toEqual([
      { photo_path: `${res.id}/${p.id}.jpg`, mission: "Foto blu", who: "Gina (Gigi)", status: "pending" },
      { photo_path: `${res.id}/${a.id}.jpg`, mission: "Foto rossa", who: "Gina (Gigi)", status: "approved" },
      { photo_path: `${res.id}/${r.id}.jpg`, mission: "Foto verde", who: "Gina (Gigi)", status: "rejected" },
    ]);
    expect(await archivedFiles(res.id)).toEqual([`${a.id}.jpg`, `${p.id}.jpg`, `${r.id}.jpg`].sort());
  });

  it("a proof whose file is gone is skipped and counted", async () => {
    const host = await createGuest("Host", { host: true });
    const g = await createGuest("Gina");
    await proof(g, "Ok", "approved");
    const gone = await proof(g, "Persa", "approved");
    await admin.storage.from("proofs").remove([gone.path]);

    const res = await saveEveningCore(host.client, { name: "Festa", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");
    expect(res.photos).toBe(1);
    expect(res.photosMissing).toBe(1);
  });

  it("archived photos survive Reset serata and stay viewable", async () => {
    const host = await createGuest("Host", { host: true });
    const g = await createGuest("Gina");
    await proof(g, "Foto rossa", "approved");
    const res = await saveEveningCore(host.client, { name: "Festa", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");

    await resetEveningCore(admin);

    const { data: rows } = await host.client
      .from("saved_evening_photos")
      .select("photo_path")
      .eq("evening_id", res.id);
    expect(rows).toHaveLength(1);
    const { data: signed } = await host.client.storage
      .from("evening_photos")
      .createSignedUrl(rows![0].photo_path, 60);
    const fetched = await fetch(signed!.signedUrl);
    expect(fetched.ok).toBe(true);
    expect(new Uint8Array(await fetched.arrayBuffer())).toEqual(JPEG);
  });

  it("deleting the evening removes its archived files", async () => {
    const host = await createGuest("Host", { host: true });
    const g = await createGuest("Gina");
    await proof(g, "Foto rossa", "approved");
    const res = await saveEveningCore(host.client, { name: "Festa", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");
    expect(await archivedFiles(res.id)).toHaveLength(1);

    await removeEveningPhotos(host.client, res.id);
    await host.client.from("saved_evenings").delete().eq("id", res.id);

    expect(await archivedFiles(res.id)).toEqual([]);
    const { count } = await admin.from("saved_evening_photos").select("*", { count: "exact", head: true });
    expect(count).toBe(0);
  });

  it("guests cannot read archived photos", async () => {
    const host = await createGuest("Host", { host: true });
    const g = await createGuest("Gina");
    await proof(g, "Foto rossa", "approved");
    const res = await saveEveningCore(host.client, { name: "Festa", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");

    const { data: rows } = await g.client.from("saved_evening_photos").select("*");
    expect(rows ?? []).toEqual([]);
    const { data: files } = await g.client.storage.from("evening_photos").list(String(res.id));
    expect(files ?? []).toEqual([]);
  });
});

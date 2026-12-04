import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadMission } from "@/lib/missions/load";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb } from "./helpers";

async function insert<T = { id: number }>(table: string, row: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data as T;
}

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

describe("loadMission", () => {
  beforeEach(resetDb);

  it("a proof on a lost duel returns duel_lost", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const m = await insert("missions", { kind: "duel", title: "duello", points: 10, requires_photo: false });
    const duel = await insert("duels", { mission_id: m.id });
    const now = new Date().toISOString();
    const { data: rows, error } = await admin
      .from("assignments")
      .insert([
        { mission_id: m.id, user_id: a.id, duel_id: duel.id, released_at: now },
        { mission_id: m.id, user_id: b.id, duel_id: duel.id, released_at: now },
      ])
      .select("id, user_id");
    if (error) throw error;
    await setPhase("missions");
    const aId = rows!.find((r) => r.user_id === a.id)!.id as number;
    const bId = rows!.find((r) => r.user_id === b.id)!.id as number;
    expect(await createSubmissionCore(a.client, a.id, { assignmentId: aId, photoPath: null })).toEqual({
      ok: true,
      status: "approved",
    });
    expect(await createSubmissionCore(b.client, b.id, { assignmentId: bId, photoPath: null })).toEqual({
      ok: false,
      error: "duel_lost",
    });
  });

  it("returns the guest's own mission with its duration", async () => {
    const g1 = await createGuest("anna");
    const solo = await insert("missions", {
      kind: "individual",
      title: "Solo",
      points: 10,
      duration_minutes: 5,
    });
    const a1 = await insert("assignments", { mission_id: solo.id, user_id: g1.id });
    await setPhase("missions");

    const res = await loadMission(g1.client, g1.id, a1.id);
    expect(res).not.toBeNull();
    expect(res!.card.assignmentId).toBe(a1.id);
    expect(res!.card.title).toBe("Solo");
    expect(res!.card.durationMinutes).toBe(5);
    expect(res!.card.myPhotoPath).toBeNull();
    expect(res!.card.pointsAwarded).toBe(0);
  });

  it("returns the team's group mission with the teammates", async () => {
    const g1 = await createGuest("anna");
    const g2 = await createGuest("bruno");
    const team = await insert("groups", { name: "Alfa" });
    for (const user of [g1.id, g2.id]) {
      const { error } = await admin.from("group_members").insert({ user_id: user, group_id: team.id });
      if (error) throw error;
    }
    const m = await insert("missions", { kind: "group", title: "Squadra", points: 30 });
    const a = await insert("assignments", { mission_id: m.id, group_id: team.id });
    await setPhase("missions");

    const res = await loadMission(g1.client, g1.id, a.id);
    expect(res).not.toBeNull();
    expect(res!.card.kind).toBe("group");
    expect(res!.card.durationMinutes).toBeNull();
    expect(res!.teamName).toBe("Alfa");
    expect(res!.teammates).toHaveLength(1);
  });

  it("returns null for another guest's mission and for a nonexistent id, also for a host", async () => {
    const host = await createGuest("host", { host: true });
    const g1 = await createGuest("anna");
    const g2 = await createGuest("bruno");
    const solo = await insert("missions", { kind: "individual", title: "Solo", points: 10 });
    const a2 = await insert("assignments", { mission_id: solo.id, user_id: g2.id });
    await setPhase("missions");

    expect(await loadMission(g1.client, g1.id, a2.id)).toBeNull();
    expect(await loadMission(host.client, host.id, a2.id)).toBeNull();
    expect(await loadMission(g1.client, g1.id, 999_999)).toBeNull();
  });

  it("sets pointsAwarded and myPhotoPath after an approved photo submission", async () => {
    const g1 = await createGuest("anna");
    const m = await insert("missions", { kind: "individual", title: "Foto", points: 40 });
    const a = await insert("assignments", { mission_id: m.id, user_id: g1.id });
    await setPhase("missions");

    const id = randomUUID();
    const photoPath = `${g1.id}/${id}.jpg`;
    const up = await g1.client.storage
      .from("proofs")
      .upload(photoPath, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    const sub = await createSubmissionCore(g1.client, g1.id, { id, assignmentId: a.id, photoPath });
    expect(sub.ok).toBe(true);

    const pending = await loadMission(g1.client, g1.id, a.id);
    expect(pending!.card.status).toBe("pending");
    expect(pending!.card.myPhotoPath).toBe(photoPath);
    expect(pending!.card.pointsAwarded).toBe(0);

    const { error } = await admin.from("submissions").update({ status: "approved" }).eq("id", id);
    if (error) throw error;

    const approved = await loadMission(g1.client, g1.id, a.id);
    expect(approved!.card.status).toBe("approved");
    expect(approved!.card.myPhotoPath).toBe(photoPath);
    expect(approved!.card.pointsAwarded).toBe(40);
    await admin.storage.from("proofs").remove([photoPath]);
  });
});

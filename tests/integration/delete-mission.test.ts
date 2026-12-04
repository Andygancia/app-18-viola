import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { deleteMissionCore, missionDeleteInfoCore } from "@/lib/missions/delete";
import { guestLabel } from "@/lib/profile/label";
import { createSubmissionCore } from "@/lib/missions/submit";
import { admin, createGuest, resetDb, startMissionsNow } from "./helpers";

async function setup() {
  const host = await createGuest("host", { host: true });
  const guests = [];
  for (let i = 0; i < 9; i++) guests.push(await createGuest(`guest${i}`));
  await startMissionsNow();
  const { data: members } = await admin.from("group_members").select("user_id, group_id");
  const gid = members![0].group_id as number;
  const uid = members!.find((m) => m.group_id === gid)!.user_id as string;
  const guest = guests.find((g) => g.id === uid)!;
  const { data: asg } = await admin
    .from("assignments")
    .select("id, mission_id")
    .eq("group_id", gid)
    .limit(1)
    .single();
  return { host, guest, gid, assignmentId: asg!.id as number, missionId: asg!.mission_id as number };
}

async function submit(guest: { id: string; client: SupabaseClient }, assignmentId: number) {
  const id = crypto.randomUUID();
  const up = await guest.client.storage
    .from("proofs")
    .upload(`${guest.id}/${id}.jpg`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: "image/jpeg" });
  expect(up.error).toBeNull();
  const res = await createSubmissionCore(guest.client, guest.id, {
    id,
    assignmentId,
    photoPath: `${guest.id}/${id}.jpg`,
  });
  expect(res.ok).toBe(true);
}

describe("delete mission", () => {
  beforeEach(resetDb);

  it("info counts recipients and proofs", async () => {
    const { host, guest, assignmentId, missionId } = await setup();
    const { data: all } = await admin.from("assignments").select("id").eq("mission_id", missionId);
    await submit(guest, assignmentId);
    const info = await missionDeleteInfoCore(host.client, missionId);
    expect(info).toEqual({ recipients: all!.length, proofs: 1 });
  });

  it("delete keeps proof with mission title and team label", async () => {
    const { host, guest, gid, assignmentId, missionId } = await setup();
    await submit(guest, assignmentId);
    const { data: m } = await admin.from("missions").select("title").eq("id", missionId).single();
    const { data: g } = await admin.from("groups").select("name").eq("id", gid).single();
    const res = await deleteMissionCore(host.client, missionId);
    expect(res).toEqual({ ok: true });
    const { data: gone } = await admin.from("missions").select("id").eq("id", missionId);
    expect(gone).toHaveLength(0);
    const { data: subs } = await admin
      .from("submissions")
      .select("assignment_id, mission_title, author_label");
    expect(subs).toEqual([
      { assignment_id: null, mission_title: m!.title, author_label: g!.name ?? `Squadra ${gid}` },
    ]);
  });

  it("delete keeps individual proof with guest label", async () => {
    const host = await createGuest("host", { host: true });
    const g = await createGuest("gina solo");
    await admin.from("profiles").update({ nickname: "Gigi" }).eq("id", g.id);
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
    await submit(g, asg!.id as number);
    const { data: prof } = await admin.from("profiles").select("display_name, nickname").eq("id", g.id).single();
    expect(await deleteMissionCore(host.client, m!.id as number)).toEqual({ ok: true });
    const { data: subs } = await admin
      .from("submissions")
      .select("assignment_id, mission_title, author_label");
    expect(subs).toEqual([
      {
        assignment_id: null,
        mission_title: "Foto rossa",
        author_label: guestLabel(prof!.display_name, prof!.nickname),
      },
    ]);
  });

  it("delete returns not_found for missing id", async () => {
    const { host } = await setup();
    expect(await deleteMissionCore(host.client, 999999)).toEqual({ ok: false, error: "not_found" });
  });
});

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

type Guest = Awaited<ReturnType<typeof createGuest>>;

const uploaded: { bucket: string; path: string }[] = [];

async function setDisabled(id: string, on: boolean) {
  const { error } = await admin
    .from("profiles")
    .update({ disabled_at: on ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw error;
}

describe("disabled accounts cannot write (token still valid)", () => {
  let g: Guest;
  let other: Guest;
  beforeEach(async () => {
    await resetDb();
    await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    await createGuest("host au", { host: true });
    g = await createGuest("gina au");
    other = await createGuest("paolo au");
  });
  afterEach(async () => {
    for (const u of uploaded.splice(0)) await admin.storage.from(u.bucket).remove([u.path]);
  });

  it("song requests: insert and delete refused, insert works again once re-enabled", async () => {
    const ok = await g.client
      .from("song_requests")
      .insert({ user_id: g.id, title: "Canzone", artist: "Artista" })
      .select("id")
      .single();
    expect(ok.error).toBeNull();
    await setDisabled(g.id, true);
    const ins = await g.client.from("song_requests").insert({ user_id: g.id, title: "Altra", artist: "X" });
    expect(ins.error).not.toBeNull();
    await g.client.from("song_requests").delete().eq("id", ok.data!.id);
    const { data } = await admin.from("song_requests").select("id").eq("id", ok.data!.id);
    expect(data).toHaveLength(1);
    await setDisabled(g.id, false);
    const again = await g.client.from("song_requests").insert({ user_id: g.id, title: "Altra", artist: "X" });
    expect(again.error).toBeNull();
  });

  it("another active guest is unaffected", async () => {
    await setDisabled(g.id, true);
    const res = await other.client.from("song_requests").insert({ user_id: other.id, title: "Canzone", artist: "A" });
    expect(res.error).toBeNull();
  });

  it("profile update refused", async () => {
    await setDisabled(g.id, true);
    await g.client.from("profiles").update({ nickname: "Nuovo" }).eq("id", g.id);
    const { data } = await admin.from("profiles").select("nickname").eq("id", g.id).single();
    expect(data?.nickname).not.toBe("Nuovo");
    await setDisabled(g.id, false);
    await g.client.from("profiles").update({ nickname: "Nuovo" }).eq("id", g.id);
    const after = await admin.from("profiles").select("nickname").eq("id", g.id).single();
    expect(after.data?.nickname).toBe("Nuovo");
  });

  it("proof insert refused (file uploaded and assignment created before disabling)", async () => {
    const { data: m } = await admin
      .from("missions")
      .insert({ kind: "individual", title: "Prova", points: 10, requires_photo: true })
      .select("id")
      .single();
    const { data: a } = await admin
      .from("assignments")
      .insert({ mission_id: m!.id, user_id: g.id, released_at: new Date().toISOString() })
      .select("id")
      .single();
    const id = randomUUID();
    const path = `${g.id}/${id}.jpg`;
    const up = await g.client.storage.from("proofs").upload(path, JPEG, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    uploaded.push({ bucket: "proofs", path });
    await setDisabled(g.id, true);
    const res = await g.client
      .from("submissions")
      .insert({ id, assignment_id: a!.id, submitted_by: g.id, photo_path: path })
      .select("id")
      .maybeSingle();
    expect(res.error).not.toBeNull();
    await setDisabled(g.id, false);
    const ok = await g.client
      .from("submissions")
      .insert({ id, assignment_id: a!.id, submitted_by: g.id, photo_path: path })
      .select("id")
      .maybeSingle();
    expect(ok.error).toBeNull();
  });

  it("storage uploads to avatars and proofs refused", async () => {
    await setDisabled(g.id, true);
    const av = await g.client.storage.from("avatars").upload(`${g.id}/x.jpg`, JPEG, { contentType: "image/jpeg" });
    expect(av.error).not.toBeNull();
    const pr = await g.client.storage.from("proofs").upload(`${g.id}/y.jpg`, JPEG, { contentType: "image/jpeg" });
    expect(pr.error).not.toBeNull();
    await setDisabled(g.id, false);
    const av2 = await g.client.storage.from("avatars").upload(`${g.id}/x.jpg`, JPEG, { contentType: "image/jpeg" });
    expect(av2.error).toBeNull();
    uploaded.push({ bucket: "avatars", path: `${g.id}/x.jpg` });
  });

  it("rpc contest_malus, start_vote, cast_vote refuse a disabled caller", async () => {
    const { data: m } = await admin
      .from("missions")
      .insert({ kind: "individual", title: "Braccio /votazione", points: 10, requires_photo: false })
      .select("id")
      .single();
    const mk = async (uid: string) => {
      const { data } = await admin
        .from("assignments")
        .insert({ mission_id: m!.id, user_id: uid, released_at: new Date().toISOString() })
        .select("id")
        .single();
      return data!.id as number;
    };
    const mine = await mk(g.id);
    const theirs = await mk(other.id);

    // other starts a vote: g is an eligible voter
    expect((await other.client.rpc("start_vote", { p_assignment: theirs })).data).toBe("ok");
    const { data: poll } = await admin.from("polls").select("id").eq("assignment_id", theirs).single();

    await setDisabled(g.id, true);
    const c = await g.client.rpc("contest_malus", { p_report: 1 });
    expect(c.error?.message).toMatch(/disabled/);
    const s = await g.client.rpc("start_vote", { p_assignment: mine });
    expect(s.error).toBeNull();
    expect(s.data).toBe("not_yours");
    const v = await g.client.rpc("cast_vote", { p_poll: poll!.id, p_answer: "yes" });
    expect(v.error).toBeNull();
    expect(v.data).toBe("not_voter");

    await setDisabled(g.id, false);
    expect((await g.client.rpc("cast_vote", { p_poll: poll!.id, p_answer: "yes" })).data).toBe("ok");
    expect((await g.client.rpc("start_vote", { p_assignment: mine })).data).toBe("ok");
  });
});

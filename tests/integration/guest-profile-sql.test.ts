import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

// Storage objects survive resetDb: every uploaded path is removed after each test.
const uploaded: string[] = [];

describe("guest profile sql", () => {
  beforeEach(resetDb);
  afterEach(async () => {
    if (uploaded.length) await admin.storage.from("avatars").remove(uploaded.splice(0));
  });

  it("guest can set own nickname and avatar_path", async () => {
    const a = await createGuest("anna");
    const avatar = `${a.id}/${randomUUID()}.jpg`;
    const { error } = await a.client
      .from("profiles")
      .update({ nickname: "Pippo", avatar_path: avatar })
      .eq("id", a.id);
    expect(error).toBeNull();
    const { data } = await a.client
      .from("profiles")
      .select("nickname, avatar_path")
      .eq("id", a.id)
      .single();
    expect(data).toEqual({ nickname: "Pippo", avatar_path: avatar });
  });

  it("guest cannot update display_name", async () => {
    const a = await createGuest("anna");
    const { error } = await a.client
      .from("profiles")
      .update({ display_name: "Mallory" })
      .eq("id", a.id);
    expect(error).not.toBeNull();
    const { data } = await admin.from("profiles").select("display_name").eq("id", a.id).single();
    expect(data!.display_name).not.toBe("Mallory");
  });

  it("nickname unique case-insensitive", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    expect((await a.client.from("profiles").update({ nickname: "Pippo" }).eq("id", a.id)).error).toBeNull();
    const { error } = await b.client.from("profiles").update({ nickname: "PIPPO" }).eq("id", b.id);
    expect(error?.code).toBe("23505");
  });

  it("nickname check rejects padding, whitespace runs and control characters", async () => {
    const a = await createGuest("anna");
    for (const nickname of [" Pippo", "Pippo ", "Pi  ppo", "Pi\tppo", "Pi\u0001ppo", "Pi\nppo"]) {
      const { error } = await a.client.from("profiles").update({ nickname }).eq("id", a.id);
      expect(error?.code, JSON.stringify(nickname)).toBe("23514");
    }
    expect((await a.client.from("profiles").update({ nickname: "Pi ppo" }).eq("id", a.id)).error).toBeNull();
  });

  it("guest cannot point avatar_path at another guest's file", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    for (const avatar_path of [`${b.id}/${randomUUID()}.jpg`, `${a.id}/../${b.id}/${randomUUID()}.jpg`, `${a.id}/x.jpg`]) {
      const { error } = await a.client.from("profiles").update({ avatar_path }).eq("id", a.id);
      expect(error?.code, avatar_path).toBe("23514");
    }
    const { data } = await admin.from("profiles").select("avatar_path").eq("id", a.id).single();
    expect(data!.avatar_path).toBeNull();
  });

  it("nickname length check", async () => {
    const a = await createGuest("anna");
    const short = await a.client.from("profiles").update({ nickname: "a" }).eq("id", a.id);
    expect(short.error?.code).toBe("23514");
    const long = await a.client.from("profiles").update({ nickname: "x".repeat(21) }).eq("id", a.id);
    expect(long.error?.code).toBe("23514");
  });

  it("guest can upload to own avatars folder, cannot upload to another guest's folder, can read another guest's avatar", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const own = `${a.id}/${randomUUID()}.jpg`;
    uploaded.push(own);
    const up = await a.client.storage.from("avatars").upload(own, JPEG, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();

    const foreign = `${b.id}/${randomUUID()}.jpg`;
    uploaded.push(foreign);
    const bad = await a.client.storage.from("avatars").upload(foreign, JPEG, { contentType: "image/jpeg" });
    expect(bad.error).not.toBeNull();

    const signed = await b.client.storage.from("avatars").createSignedUrl(own, 3600);
    expect(signed.error).toBeNull();
    const dl = await b.client.storage.from("avatars").download(own);
    expect(dl.error).toBeNull();
  });

  it("guest cannot delete another guest's avatar; host can", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const own = `${a.id}/${randomUUID()}.jpg`;
    uploaded.push(own);
    expect((await a.client.storage.from("avatars").upload(own, JPEG, { contentType: "image/jpeg" })).error).toBeNull();

    await b.client.storage.from("avatars").remove([own]);
    const still = await admin.storage.from("avatars").list(a.id);
    expect(still.data?.map((f) => f.name)).toContain(own.split("/")[1]);

    expect((await host.client.storage.from("avatars").remove([own])).error).toBeNull();
    const gone = await admin.storage.from("avatars").list(a.id);
    expect(gone.data ?? []).toHaveLength(0);
  });

  it("leaderboard returns nickname and avatar_path", async () => {
    const a = await createGuest("anna");
    const avatar = `${a.id}/${randomUUID()}.jpg`;
    const set = await admin
      .from("profiles")
      .update({ nickname: "Pippo", avatar_path: avatar })
      .eq("id", a.id);
    expect(set.error).toBeNull();
    await admin.from("event_settings").update({ leaderboard_visible: true }).eq("id", 1);
    const { data, error } = await a.client.rpc("leaderboard");
    expect(error).toBeNull();
    expect(data).toEqual([
      {
        user_id: a.id,
        display_name: "anna",
        nickname: "Pippo",
        avatar_path: avatar,
        points: 0,
        completed: 0,
      },
    ]);
  });

  it("saved_evening_guests has a nickname column", async () => {
    const { data: ev } = await admin
      .from("saved_evenings")
      .insert({ name: "s", event_date: "2026-11-14" })
      .select("id")
      .single();
    const { error } = await admin.from("saved_evening_guests").insert({
      evening_id: ev!.id,
      display_name: "anna",
      nickname: "Pippo",
      points: 0,
      completed: 0,
      rank: 1,
    });
    expect(error).toBeNull();
  });
});

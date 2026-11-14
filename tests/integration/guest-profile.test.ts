import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signAvatarUrls } from "../../src/lib/profile/avatars";
import { clearGuestAvatarCore, clearGuestNicknameCore } from "../../src/lib/guests/manage";
import { saveProfileCore } from "../../src/lib/profile/save";
import { admin, createGuest, resetDb } from "./helpers";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

// Storage objects survive resetDb: every uploaded path is removed after each test.
const uploaded: string[] = [];

async function upload(client: SupabaseClient, userId: string): Promise<string> {
  const path = `${userId}/${randomUUID()}.jpg`;
  uploaded.push(path);
  const { error } = await client.storage.from("avatars").upload(path, JPEG, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

async function listFolder(userId: string): Promise<string[]> {
  const { data, error } = await admin.storage.from("avatars").list(userId);
  if (error) throw error;
  return (data ?? []).map((o) => `${userId}/${o.name}`);
}

async function profile(id: string) {
  const { data, error } = await admin
    .from("profiles")
    .select("nickname, avatar_path")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

describe("saveProfileCore", () => {
  beforeEach(resetDb);
  afterEach(async () => {
    if (uploaded.length) await admin.storage.from("avatars").remove(uploaded.splice(0));
  });

  it("saves the normalized nickname", async () => {
    const a = await createGuest("anna");
    const res = await saveProfileCore(a.client, a.id, { nickname: "  Pi   ppo " });
    expect(res).toEqual({ ok: true });
    expect(await profile(a.id)).toEqual({ nickname: "Pi ppo", avatar_path: null });
  });

  it("rejects an invalid length", async () => {
    const a = await createGuest("anna");
    expect(await saveProfileCore(a.client, a.id, { nickname: "a" })).toEqual({ ok: false, error: "length" });
  });

  it("returns taken for the same nickname with different case", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo" })).toEqual({ ok: true });
    expect(await saveProfileCore(b.client, b.id, { nickname: "pippo" })).toEqual({ ok: false, error: "taken" });
    expect((await profile(b.id)).nickname).toBeNull();
  });

  it("rejects a path in another user's folder or with a bad shape", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const foreign = await upload(b.client, b.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: foreign })).toEqual({
      ok: false,
      error: "invalid_path",
    });
    expect(
      await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: `${a.id}/../x.jpg` }),
    ).toEqual({ ok: false, error: "invalid_path" });
    expect(await profile(a.id)).toEqual({ nickname: null, avatar_path: null });
  });

  it("keeps the avatar when avatarPath is undefined", async () => {
    const a = await createGuest("anna");
    const first = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: first })).toEqual({ ok: true });
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pluto" })).toEqual({ ok: true });
    expect(await profile(a.id)).toEqual({ nickname: "Pluto", avatar_path: first });
    expect(await listFolder(a.id)).toEqual([first]);
  });

  it("replacing the avatar deletes the old file", async () => {
    const a = await createGuest("anna");
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo" })).toEqual({ ok: true });
    const first = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: first })).toEqual({ ok: true });
    const second = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: second })).toEqual({ ok: true });
    expect(await profile(a.id)).toEqual({ nickname: "Pippo", avatar_path: second });
    expect(await listFolder(a.id)).toEqual([second]);
  });

  it("avatarPath null removes the file and clears the column", async () => {
    const a = await createGuest("anna");
    const first = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: first })).toEqual({ ok: true });
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: null })).toEqual({ ok: true });
    expect(await profile(a.id)).toEqual({ nickname: "Pippo", avatar_path: null });
    expect(await listFolder(a.id)).toEqual([]);
  });

  it("does not delete the old file when the save fails", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    expect(await saveProfileCore(b.client, b.id, { nickname: "Pippo" })).toEqual({ ok: true });
    const first = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Anna", avatarPath: first })).toEqual({ ok: true });
    const second = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "PIPPO", avatarPath: second })).toEqual({
      ok: false,
      error: "taken",
    });
    expect(await profile(a.id)).toEqual({ nickname: "Anna", avatar_path: first });
    expect((await listFolder(a.id)).sort()).toEqual([first, second].sort());
  });
});

describe("signAvatarUrls", () => {
  beforeEach(resetDb);
  afterEach(async () => {
    if (uploaded.length) await admin.storage.from("avatars").remove(uploaded.splice(0));
  });

  it("returns a signed URL for each non-null path", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const pa = await upload(a.client, a.id);
    const pb = await upload(b.client, b.id);
    const urls = await signAvatarUrls(b.client, [pa, null, pb, pa]);
    expect([...urls.keys()].sort()).toEqual([pa, pb].sort());
    for (const url of urls.values()) expect((await fetch(url)).status).toBe(200);
  });

  it("returns an empty map when there are no paths", async () => {
    const a = await createGuest("anna");
    expect((await signAvatarUrls(a.client, [null, null])).size).toBe(0);
    expect((await signAvatarUrls(a.client, [])).size).toBe(0);
  });
});

describe("host moderation", () => {
  beforeEach(resetDb);
  afterEach(async () => {
    if (uploaded.length) await admin.storage.from("avatars").remove(uploaded.splice(0));
  });

  it("clearing a nickname nulls it", async () => {
    const a = await createGuest("anna");
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo" })).toEqual({ ok: true });
    await clearGuestNicknameCore(admin, a.id);
    expect((await profile(a.id)).nickname).toBeNull();
  });

  it("clearing an avatar removes the file and nulls the path", async () => {
    const a = await createGuest("anna");
    const path = await upload(a.client, a.id);
    expect(await saveProfileCore(a.client, a.id, { nickname: "Pippo", avatarPath: path })).toEqual({ ok: true });
    await clearGuestAvatarCore(admin, a.id);
    expect(await profile(a.id)).toEqual({ nickname: "Pippo", avatar_path: null });
    expect(await listFolder(a.id)).toEqual([]);
  });
});

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { signAvatarUrls } from "@/lib/profile/avatars";
import { saveProfileCore } from "@/lib/profile/save";

const USER = "11111111-2222-3333-4444-555555555555";
const OWN = `${USER}/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`;

// A client that must never be reached: the guards answer before any call.
const untouchable = new Proxy({}, {
  get() {
    throw new Error("client must not be used");
  },
}) as unknown as SupabaseClient;

describe("saveProfileCore runtime guards", () => {
  it("non-string nickname is a length error, not a throw", async () => {
    for (const nickname of [undefined, null, 42, {}, ["Pippo"]]) {
      expect(
        await saveProfileCore(untouchable, USER, { nickname } as unknown as { nickname: string }),
      ).toEqual({ ok: false, error: "length" });
    }
  });

  it("avatarPath that is neither undefined, null nor an own path is invalid_path", async () => {
    for (const avatarPath of [42, {}, [OWN], true, "", `${USER}/x.jpg`]) {
      expect(
        await saveProfileCore(untouchable, USER, {
          nickname: "Pippo",
          avatarPath,
        } as unknown as { nickname: string; avatarPath?: string | null }),
      ).toEqual({ ok: false, error: "invalid_path" });
    }
  });
});

describe("signAvatarUrls failures", () => {
  it("returns an empty map when createSignedUrls throws", async () => {
    const client = {
      storage: {
        from: () => ({
          createSignedUrls: async () => {
            throw new Error("network down");
          },
        }),
      },
    } as unknown as SupabaseClient;
    const urls = await signAvatarUrls(client, [OWN]);
    expect(urls.size).toBe(0);
  });
});

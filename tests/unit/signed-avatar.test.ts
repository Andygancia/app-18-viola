import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signedAvatarUrls, _resetSignedAvatarCache } from "@/lib/profile/signed-avatar";

function stub() {
  let n = 0;
  const createSignedUrls = vi.fn(async (paths: string[]) => ({
    data: paths.map((path) => ({ path, signedUrl: `https://x/${path}?t=${++n}`, error: null })),
    error: null,
  }));
  const client = { storage: { from: () => ({ createSignedUrls }) } } as unknown as SupabaseClient;
  return { client, createSignedUrls };
}

describe("signedAvatarUrls", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    _resetSignedAvatarCache();
  });
  afterEach(() => vi.useRealTimers());

  it("returns the identical URL within 50 min without a new client call", async () => {
    const { client, createSignedUrls } = stub();
    const a = await signedAvatarUrls(client, ["a.jpg"]);
    vi.advanceTimersByTime(49 * 60_000);
    const b = await signedAvatarUrls(client, ["a.jpg"]);
    expect(b.get("a.jpg")).toBe(a.get("a.jpg"));
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it("re-signs after 50 min", async () => {
    const { client, createSignedUrls } = stub();
    const a = await signedAvatarUrls(client, ["a.jpg"]);
    vi.advanceTimersByTime(50 * 60_000 + 1);
    const b = await signedAvatarUrls(client, ["a.jpg"]);
    expect(b.get("a.jpg")).not.toBe(a.get("a.jpg"));
    expect(createSignedUrls).toHaveBeenCalledTimes(2);
  });

  it("signs only unknown paths in a mixed call", async () => {
    const { client, createSignedUrls } = stub();
    await signedAvatarUrls(client, ["a.jpg"]);
    const m = await signedAvatarUrls(client, ["a.jpg", "b.jpg"]);
    expect(createSignedUrls).toHaveBeenCalledTimes(2);
    expect(createSignedUrls.mock.calls[1][0]).toEqual(["b.jpg"]);
    expect(m.size).toBe(2);
  });
});

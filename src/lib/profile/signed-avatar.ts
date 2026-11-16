import type { SupabaseClient } from "@supabase/supabase-js";

const TTL_SECONDS = 3600;
// Memo shorter than the URL TTL: a reused URL always has at least 10 min of validity left.
const MEMO_MS = 50 * 60_000;

// Module-level memo, one per server instance. Plain Map rather than "use cache": it works the same
// inside and outside "use cache: private" scopes, and avatars are visible to every authenticated
// guest (leaderboard), so sharing a signed URL between users leaks nothing.
const memo = new Map<string, { url: string; expiresAt: number }>();

/** Test hook. */
export function _resetSignedAvatarCache() {
  memo.clear();
}

/** Signed avatar URLs, stable per path for 50 min. Failures leave a path out of the map. */
export async function signedAvatarUrls(
  client: SupabaseClient,
  paths: string[],
): Promise<Map<string, string>> {
  const now = Date.now();
  const out = new Map<string, string>();
  const unknown: string[] = [];
  for (const p of new Set(paths)) {
    const hit = memo.get(p);
    if (hit && hit.expiresAt > now) out.set(p, hit.url);
    else unknown.push(p);
  }
  if (unknown.length === 0) return out;
  try {
    const { data } = await client.storage.from("avatars").createSignedUrls(unknown, TTL_SECONDS);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) {
        memo.set(item.path, { url: item.signedUrl, expiresAt: now + MEMO_MS });
        out.set(item.path, item.signedUrl);
      }
    }
  } catch (err) {
    console.error("signedAvatarUrls failed", err);
  }
  return out;
}

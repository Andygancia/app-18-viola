import type { SupabaseClient } from "@supabase/supabase-js";

const TTL_SECONDS = 3600;

/** Signs every distinct non-null avatar path in one call; failures just leave a path out of the map (or leave the map empty). */
export async function signAvatarUrls(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  try {
    const { data } = await client.storage.from("avatars").createSignedUrls(unique, TTL_SECONDS);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
    }
  } catch (err) {
    // Avatars are decoration: the page falls back to initials rather than failing.
    console.error("signAvatarUrls failed", err);
    return new Map();
  }
  return out;
}

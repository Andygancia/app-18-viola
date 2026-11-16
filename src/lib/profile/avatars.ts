import type { SupabaseClient } from "@supabase/supabase-js";
import { signedAvatarUrls } from "@/lib/profile/signed-avatar";

/** Signs every distinct non-null avatar path (memoized, stable URLs); failures just leave a path out of the map. */
export async function signAvatarUrls(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  if (unique.length === 0) return new Map();
  return signedAvatarUrls(client, unique);
}

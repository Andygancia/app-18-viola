import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE = 100;

/**
 * The host must type exactly "RESET" (case-sensitive). Surrounding whitespace is trimmed so a stray
 * space from the phone keyboard does not block the host; anything else (e.g. "reset") is rejected.
 */
export function isResetConfirmed(text: string): boolean {
  return typeof text === "string" && text.trim() === "RESET";
}

type Entry = { name: string; id: string | null };

async function listAll(admin: SupabaseClient, bucket: string, prefix: string): Promise<Entry[]> {
  const out: Entry[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Entry[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** Removes every object of a bucket; returns how many were removed. */
async function emptyBucket(admin: SupabaseClient, bucket: string): Promise<number> {
  const top = await listAll(admin, bucket, "");
  const paths: string[] = [];
  for (const entry of top) {
    if (entry.id === null) {
      // A folder (user id): list its files.
      for (const file of await listAll(admin, bucket, entry.name)) {
        if (file.id !== null) paths.push(`${entry.name}/${file.name}`);
      }
    } else {
      paths.push(entry.name);
    }
  }
  let removed = 0;
  for (let i = 0; i < paths.length; i += PAGE) {
    const batch = paths.slice(i, i + PAGE);
    const { data, error } = await admin.storage.from(bucket).remove(batch);
    if (error) throw new Error(error.message);
    removed += data?.length ?? batch.length;
  }
  return removed;
}

export async function resetEveningCore(
  admin: SupabaseClient,
): Promise<{ guestsRemoved: number; guestsFailed: number; photosRemoved: number }> {
  const { data, error } = await admin.rpc("reset_evening");
  if (error) throw new Error(error.message);
  const guestIds = (data ?? []) as string[];

  const photosRemoved = await emptyBucket(admin, "proofs");
  await emptyBucket(admin, "avatars");
  // The host's profile survives the reset: its avatar file is gone, so drop the dangling path.
  const { error: avErr } = await admin
    .from("profiles")
    .update({ avatar_path: null })
    .not("avatar_path", "is", null);
  if (avErr) throw new Error(avErr.message);

  let guestsRemoved = 0;
  let guestsFailed = 0;
  for (const id of guestIds) {
    const { error: delErr } = await admin.auth.admin.deleteUser(id);
    if (delErr) {
      console.error("reset: deleteUser failed", id, delErr);
      guestsFailed += 1;
    }
    else guestsRemoved += 1;
  }
  return { guestsRemoved, guestsFailed, photosRemoved };
}

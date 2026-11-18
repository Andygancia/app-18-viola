import type { SupabaseClient } from "@supabase/supabase-js";
import { loadProofPhotos } from "@/lib/photos/proofs";

export const EVENING_PHOTOS_BUCKET = "evening_photos";
const COPY_CONCURRENCY = 6;
const REMOVE_BATCH = 100;

/** Storage reports a missing source object as "not found" (status 400/404 depending on version). */
function isNotFound(error: { message?: string; statusCode?: string | number; status?: number }): boolean {
  const code = String(error.statusCode ?? error.status ?? "");
  return code === "404" || /not.?found/i.test(error.message ?? "");
}

/**
 * Copies every proof photo of the live evening (rejected included) into the archive bucket under
 * `<eveningId>/` and records it. A photo whose file is already gone is skipped and counted in
 * `missing`; any other failure removes what was copied and throws. `client` must be a host client.
 */
export async function archiveEveningPhotos(
  client: SupabaseClient,
  eveningId: number,
): Promise<{ saved: number; missing: number }> {
  const proofs = await loadProofPhotos(client, "all");
  const copied: { path: string; proof: (typeof proofs)[number] }[] = [];
  let missing = 0;
  try {
    for (let i = 0; i < proofs.length; i += COPY_CONCURRENCY) {
      const chunk = proofs.slice(i, i + COPY_CONCURRENCY);
      const results = await Promise.all(
        chunk.map(async (proof) => {
          const path = `${eveningId}/${proof.id}.jpg`;
          const { error } = await client.storage
            .from("proofs")
            .copy(proof.photoPath, path, { destinationBucket: EVENING_PHOTOS_BUCKET });
          return { proof, path, error };
        }),
      );
      let failure: Error | null = null;
      for (const r of results) {
        if (!r.error) copied.push({ path: r.path, proof: r.proof });
        else if (isNotFound(r.error)) missing += 1;
        else failure ??= new Error(r.error.message);
      }
      if (failure) throw failure;
    }
    if (copied.length > 0) {
      const { error } = await client.from("saved_evening_photos").insert(
        copied.map(({ path, proof }) => ({
          evening_id: eveningId,
          photo_path: path,
          mission: proof.mission,
          who: proof.who,
          status: proof.status,
          duel: proof.duel ?? null,
          taken_at: proof.createdAt,
        })),
      );
      if (error) throw new Error(error.message);
    }
  } catch (e) {
    await removeEveningFiles(client, copied.map((c) => c.path)).catch((err) =>
      console.error("archiveEveningPhotos: cleanup failed", err),
    );
    throw e;
  }
  return { saved: copied.length, missing };
}

async function removeEveningFiles(client: SupabaseClient, paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += REMOVE_BATCH) {
    const { error } = await client.storage.from(EVENING_PHOTOS_BUCKET).remove(paths.slice(i, i + REMOVE_BATCH));
    if (error) throw new Error(error.message);
  }
}

/** Removes the archived photo files of a saved evening (its rows go with the evening's cascade). */
export async function removeEveningPhotos(client: SupabaseClient, eveningId: number): Promise<void> {
  const { data, error } = await client
    .from("saved_evening_photos")
    .select("photo_path")
    .eq("evening_id", eveningId);
  if (error) throw new Error(error.message);
  await removeEveningFiles(client, (data ?? []).map((r) => r.photo_path as string));
}

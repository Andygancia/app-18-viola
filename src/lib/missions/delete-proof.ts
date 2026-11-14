import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Deletes a proof as if the mission had never been sent: removes the submission row (so its
 * points disappear from the leaderboard and the mission is "da fare" again) and the photo file.
 * Whether the guest can redo it is decided as usual by the mission's deadline.
 */
export async function deleteProofCore(
  admin: SupabaseClient,
  submissionId: string,
): Promise<{ ok: true } | { ok: false; error: "not_found" }> {
  const { data, error } = await admin
    .from("submissions")
    .delete()
    .eq("id", submissionId)
    .select("photo_path");
  if (error) throw new Error(error.message);
  const row = data?.[0] as { photo_path: string | null } | undefined;
  if (!row) return { ok: false, error: "not_found" };
  if (row.photo_path) {
    const { error: sErr } = await admin.storage.from("proofs").remove([row.photo_path]);
    // The submission is already gone; a leftover file is harmless and is removed by Reset serata.
    if (sErr) console.error("deleteProof: photo not removed", row.photo_path, sErr.message);
  }
  return { ok: true };
}

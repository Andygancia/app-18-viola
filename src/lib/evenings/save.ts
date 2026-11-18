import type { SupabaseClient } from "@supabase/supabase-js";
import { archiveEveningPhotos } from "@/lib/evenings/photos";

/** Competition ranking ("a pari merito"): 30,20,20,10 -> 1,2,2,4. Input sorted by points desc. */
export function rankRows(rows: { points: number }[]): number[] {
  const ranks: number[] = [];
  rows.forEach((row, i) => {
    ranks.push(i > 0 && row.points === rows[i - 1].points ? ranks[i - 1] : i + 1);
  });
  return ranks;
}

export type SaveEveningResult =
  | { ok: true; id: number; guests: number; photos: number; photosMissing: number }
  | { ok: false; error: "invalid" };

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Saves a snapshot of the current evening, proof photos included (copied to the archive bucket).
 * On any failure nothing is kept. `client` must be a host session client.
 */
export async function saveEveningCore(
  client: SupabaseClient,
  input: { name: string; eventDate: string },
): Promise<SaveEveningResult> {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const eventDate = typeof input?.eventDate === "string" ? input.eventDate : "";
  if (name.length < 1 || name.length > 80 || !isRealDate(eventDate)) {
    return { ok: false, error: "invalid" };
  }

  const [board, profiles] = await Promise.all([
    client.rpc("leaderboard"),
    client.from("profiles").select("id, checked_in_at").eq("is_host", false).eq("role", "guest"),
  ]);
  if (board.error) throw new Error(board.error.message);
  if (profiles.error) throw new Error(profiles.error.message);
  const rows = (board.data ?? []) as {
    user_id: string;
    display_name: string;
    nickname: string | null;
    points: number;
    completed: number;
  }[];
  const checkedIn = new Map<string, string | null>(
    (profiles.data ?? []).map((p) => [p.id as string, p.checked_in_at as string | null]),
  );
  const ranks = rankRows(rows);

  const { data: evening, error } = await client
    .from("saved_evenings")
    .insert({ name, event_date: eventDate })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const id = evening.id as number;

  if (rows.length > 0) {
    const { error: gErr } = await client.from("saved_evening_guests").insert(
      rows.map((r, i) => ({
        evening_id: id,
        display_name: r.display_name,
        nickname: r.nickname ?? null,
        checked_in_at: checkedIn.get(r.user_id) ?? null,
        points: r.points,
        completed: r.completed,
        rank: ranks[i],
      })),
    );
    if (gErr) {
      await client.from("saved_evenings").delete().eq("id", id);
      throw new Error(gErr.message);
    }
  }
  let photos: { saved: number; missing: number };
  try {
    photos = await archiveEveningPhotos(client, id);
  } catch (e) {
    await client.from("saved_evenings").delete().eq("id", id);
    throw e;
  }
  return { ok: true, id, guests: rows.length, photos: photos.saved, photosMissing: photos.missing };
}

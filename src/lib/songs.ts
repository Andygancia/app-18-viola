export type SongInput = { title: string; artist?: string | null };

/** Title required (1–120 chars); artist optional (≤120 chars, empty → null). */
export function validateSong(input: SongInput): { title: string; artist: string | null } | null {
  const title = (input.title ?? "").trim();
  const artist = (input.artist ?? "").trim();
  if (!title || title.length > 120 || artist.length > 120) return null;
  return { title, artist: artist || null };
}

type Guest = { id: string; display_name: string; nickname?: string | null };

/** Groups songs under their guest, guests sorted by name (Italian collation), songs in input order. */
export function groupSongsByGuest<G extends Guest, S extends { user_id: string }>(
  guests: G[],
  songs: S[],
  { includeEmpty }: { includeEmpty: boolean },
): { guest: G; songs: S[] }[] {
  const byGuest = new Map<string, S[]>();
  for (const s of songs) byGuest.set(s.user_id, [...(byGuest.get(s.user_id) ?? []), s]);
  return [...guests]
    .sort((a, b) => a.display_name.localeCompare(b.display_name, "it"))
    .map((guest) => ({ guest, songs: byGuest.get(guest.id) ?? [] }))
    .filter((g) => includeEmpty || g.songs.length > 0);
}

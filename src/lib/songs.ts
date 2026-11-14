export type SongInput = { title: string; artist?: string | null };

/** Title required (1–120 chars); artist optional (≤120 chars, empty → null). */
export function validateSong(input: SongInput): { title: string; artist: string | null } | null {
  const title = (input.title ?? "").trim();
  const artist = (input.artist ?? "").trim();
  if (!title || title.length > 120 || artist.length > 120) return null;
  return { title, artist: artist || null };
}

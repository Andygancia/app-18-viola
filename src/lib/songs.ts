export type SongInput = { title: string; artist: string; link?: string };

export function validateSong(
  input: SongInput,
): { title: string; artist: string; link: string | null } | null {
  const title = (input.title ?? "").trim();
  const artist = (input.artist ?? "").trim();
  const link = (input.link ?? "").trim();
  if (!title || !artist || title.length > 120 || artist.length > 120) return null;
  if (link && (!link.startsWith("https://") || link.length > 500)) return null;
  return { title, artist, link: link || null };
}

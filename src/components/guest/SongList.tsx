"use client";

import { useSafeTransition } from "@/lib/client/safe-action";
import { deleteSong } from "@/app/home/actions";

export type Song = { id: number; title: string; artist: string | null };

export function SongList({ songs }: { songs: Song[] }) {
  const { pending, error, run } = useSafeTransition();
  if (songs.length === 0) {
    return <p className="text-sm text-zinc-600">Nessuna canzone richiesta per ora.</p>;
  }
  return (
    <>
    {error && (
      <p role="alert" className="text-sm text-red-600">
        {error}
      </p>
    )}
    <ul className="flex flex-col gap-2">
      {songs.map((s) => (
        <li
          key={s.id}
          className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white text-zinc-900 px-3 py-2"
        >
          <div className="min-w-0">
            <p className="truncate font-medium">{s.title}</p>
            {s.artist && <p className="truncate text-sm text-zinc-600">{s.artist}</p>}
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deleteSong(s.id))}
            className="shrink-0 rounded-lg px-3 py-2 text-sm text-red-600 disabled:opacity-50"
          >
            Elimina
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}

"use client";

import { useSafeTransition } from "@/lib/client/safe-action";
import { deleteSong } from "@/app/(guest)/home/actions";

export type Song = { id: number; title: string; artist: string | null };

export function SongList({ songs }: { songs: Song[] }) {
  const { pending, error, run } = useSafeTransition();
  if (songs.length === 0) {
    return <p className="text-sm text-vv-text2">Nessuna canzone richiesta per ora.</p>;
  }
  return (
    <>
    {error && (
      <p role="alert" className="text-sm text-vv-ko">
        {error}
      </p>
    )}
    <ul className="flex flex-col gap-2">
      {songs.map((s) => (
        <li
          key={s.id}
          className="flex items-center justify-between gap-3 rounded-xl border border-vv-violet/20 bg-vv-card2 py-1 pl-3 pr-1"
        >
          <div className="min-w-0">
            <p className="truncate font-medium">{s.title}</p>
            {s.artist && <p className="truncate text-sm text-vv-text2">{s.artist}</p>}
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deleteSong(s.id))}
            aria-label={`Elimina ${s.title}`}
            className="min-h-11 shrink-0 rounded-lg px-3 text-sm text-vv-ko hover:bg-vv-ko/10 disabled:opacity-50"
          >
            Elimina
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}

"use client";

import { useEffect, useState, type ReactNode } from "react";

export type GridPhoto = { id: string; url: string; caption: string; status?: string; actions?: ReactNode };

/** Thumbnails; tapping one opens it full screen. */
export function PhotoGrid({ photos }: { photos: GridPhoto[] }) {
  const [open, setOpen] = useState<GridPhoto | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {photos.map((p) => (
          <li key={p.id} className="space-y-1">
            <button
              type="button"
              onClick={() => setOpen(p)}
              className="block w-full overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100"
              aria-label={`Apri foto: ${p.caption}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.caption} loading="lazy" className="aspect-square w-full object-cover" />
            </button>
            {p.status ? <p className="text-xs text-zinc-600">{p.status}</p> : null}
            {p.actions}
          </li>
        ))}
      </ul>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={open.caption}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-4"
          onClick={() => setOpen(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open.url} alt={open.caption} className="max-h-[80vh] max-w-full rounded-xl object-contain" />
          <p className="text-sm text-white">{open.caption}</p>
          <button
            type="button"
            onClick={() => setOpen(null)}
            className="rounded-lg border border-white/60 px-4 py-2 text-sm text-white"
          >
            Chiudi
          </button>
        </div>
      )}
    </>
  );
}

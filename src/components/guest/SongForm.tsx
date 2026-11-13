"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { addSong } from "@/app/home/actions";
import { NETWORK_ERROR } from "@/lib/client/safe-action";

const MESSAGES = {
  song_limit_reached: "Hai raggiunto il limite di canzoni",
  invalid: "Controlla i dati: titolo e artista sono obbligatori e il link deve iniziare con https://",
} as const;

export function SongForm({ count, max }: { count: number; max: number }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const input = {
      title: String(fd.get("title") ?? ""),
      artist: String(fd.get("artist") ?? ""),
      link: String(fd.get("link") ?? ""),
    };
    start(async () => {
      try {
        const res = await addSong(input);
        if (res.ok) {
          setError(null);
          formRef.current?.reset();
        } else {
          setError(MESSAGES[res.error]);
        }
      } catch (e) {
        unstable_rethrow(e);
        setError(NETWORK_ERROR);
      }
    });
  }

  const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-4"
    >
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Le tue canzoni</h2>
        <span className="text-sm text-zinc-600">
          {count}/{max}
        </span>
      </div>
      <input name="title" placeholder="Titolo" maxLength={120} required className={field} />
      <input name="artist" placeholder="Artista" maxLength={120} required className={field} />
      <input
        name="link"
        type="url"
        placeholder="Link (facoltativo, https://...)"
        className={field}
      />
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50"
      >
        Aggiungi canzone
      </button>
    </form>
  );
}

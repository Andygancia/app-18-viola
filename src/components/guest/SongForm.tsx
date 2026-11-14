"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { addSong } from "@/app/(guest)/home/actions";
import { NETWORK_ERROR } from "@/lib/client/safe-action";

const MESSAGES = {
  song_limit_reached: "Hai raggiunto il limite di canzoni",
  invalid: "Controlla i dati: il titolo è obbligatorio (massimo 120 caratteri)",
} as const;

/** The add-a-song fields; the card and its "x/max" counter are the caller's. */
export function SongForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const input = {
      title: String(fd.get("title") ?? ""),
      artist: String(fd.get("artist") ?? ""),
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

  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3">
      <input name="title" placeholder="Titolo" aria-label="Titolo" maxLength={120} required className="vv-input" />
      <input
        name="artist"
        placeholder="Artista (facoltativo)"
        aria-label="Artista (facoltativo)"
        maxLength={120}
        className="vv-input"
      />
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className="vv-btn w-full">
        Aggiungi canzone
      </button>
    </form>
  );
}

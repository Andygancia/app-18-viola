"use client";

import { useState, useTransition } from "react";
import { updateWelcomeText } from "@/app/host/actions";

/** Host editor for the welcome text shown at the start of the tutorial. */
export function WelcomeTextForm({ text }: { text: string }) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("text") ?? "");
    start(async () => {
      try {
        await updateWelcomeText(value);
        setError(null);
        setSaved(true);
      } catch {
        setSaved(false);
        setError("Salvataggio non riuscito");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
      <h2 className="font-semibold text-zinc-900">Testo di benvenuto</h2>
      <p className="text-sm text-zinc-600">Lo leggono gli invitati e lo staff all&apos;inizio del tutorial. Se lo lasci vuoto compare un testo predefinito.</p>
      <textarea
        name="text"
        defaultValue={text}
        maxLength={4000}
        rows={5}
        onChange={() => setSaved(false)}
        placeholder="Benvenuto a VV18..."
        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900"
      />
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
        >
          Salva
        </button>
        {saved && !error && <span className="text-sm text-green-700">Salvato</span>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { deleteInfoSection, upsertInfoSection } from "@/app/host/actions";

type Section = {
  id?: number;
  title: string;
  body: string;
  position: number;
  is_rule: boolean;
};

export function InfoSectionForm({ section }: { section: Section }) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const isNew = section.id === undefined;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const input = {
      id: section.id,
      title: String(fd.get("title") ?? ""),
      body: String(fd.get("body") ?? ""),
      position: Number(fd.get("position") ?? 0),
      isRule: fd.get("isRule") === "on",
    };
    start(async () => {
      try {
        await upsertInfoSection(input);
        setError(null);
        setSaved(true);
        if (isNew) form.reset();
      } catch {
        setSaved(false);
        setError("Salvataggio non riuscito");
      }
    });
  }

  function onDelete() {
    if (section.id === undefined) return;
    const id = section.id;
    start(async () => {
      try {
        await deleteInfoSection(id);
      } catch {
        setError("Eliminazione non riuscita");
      }
    });
  }

  const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3"
    >
      <h2 className="font-semibold text-zinc-900">{isNew ? "Nuova sezione" : section.title || "Sezione"}</h2>
      <input name="title" defaultValue={section.title} placeholder="Titolo" required className={field} />
      <textarea name="body" defaultValue={section.body} placeholder="Testo" rows={4} className={field} />
      <div className="flex flex-wrap items-center gap-4 text-zinc-900">
        <label className="flex items-center gap-2">
          Ordine
          <input
            name="position"
            type="number"
            defaultValue={section.position}
            className="w-20 rounded-xl border border-zinc-300 bg-white px-2 py-1 text-base"
          />
        </label>
        <label className="flex items-center gap-2">
          <input name="isRule" type="checkbox" defaultChecked={section.is_rule} />
          È una regola
        </label>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {isNew ? "Aggiungi" : "Salva"}
        </button>
        {!isNew && (
          <button
            type="button"
            onClick={onDelete}
            disabled={pending}
            className="rounded-xl border border-red-600 px-4 py-2 text-red-700 disabled:opacity-50"
          >
            Elimina
          </button>
        )}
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

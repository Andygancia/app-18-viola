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

  const field = "hv-input";

  return (
    <form
      onSubmit={onSubmit}
      className="hv-card flex flex-col gap-2"
    >
      <h2 className="hv-section-title">{isNew ? "Nuova sezione" : section.title || "Sezione"}</h2>
      <input name="title" defaultValue={section.title} placeholder="Titolo" required className={field} />
      <textarea name="body" defaultValue={section.body} placeholder="Testo" rows={4} className={field} />
      <div className="flex flex-wrap items-center gap-4">
        <label className="hv-label flex items-center gap-2">
          Ordine
          <input
            name="position"
            type="number"
            defaultValue={section.position}
            className="hv-input w-20"
          />
        </label>
        <label className="hv-label flex items-center gap-2">
          <input name="isRule" type="checkbox" defaultChecked={section.is_rule} className="hv-check" />
          È una regola
        </label>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="hv-btn"
        >
          {isNew ? "Aggiungi" : "Salva"}
        </button>
        {!isNew && (
          <button
            type="button"
            onClick={onDelete}
            disabled={pending}
            className="hv-btn-danger"
          >
            Elimina
          </button>
        )}
        {saved && !error && <span className="text-sm text-vv-ok">Salvato</span>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
    </form>
  );
}

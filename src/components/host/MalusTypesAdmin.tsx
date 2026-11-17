"use client";

import { useState } from "react";
import { deleteMalusType, upsertMalusType } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { MalusType } from "@/lib/malus/manage";

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";
const btn = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 disabled:opacity-50";

function TypeForm({ type, nextPosition }: { type?: MalusType; nextPosition: number }) {
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const { pending, error, run } = useSafeTransition();
  const isNew = type === undefined;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const input = {
      id: type?.id,
      title: String(fd.get("title") ?? ""),
      points: Number(fd.get("points")),
      position: Number(fd.get("position") ?? 0),
    };
    setMessage(null);
    run(async () => {
      const res = await upsertMalusType(input);
      if (res.error) {
        setIsError(true);
        setMessage(res.error);
      } else {
        setIsError(false);
        setMessage("Salvato.");
        if (isNew) form.reset();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
      <input name="title" defaultValue={type?.title ?? ""} placeholder="Nome del malus" maxLength={80} required className={`${field} w-full`} />
      <div className="flex flex-wrap items-center gap-4 text-zinc-900">
        <label className="flex items-center gap-2">
          Punti
          <input name="points" type="number" min={1} max={1000} step={1} defaultValue={type?.points ?? 10} required className={`${field} w-24`} />
        </label>
        <label className="flex items-center gap-2">
          Ordine
          <input name="position" type="number" step={1} defaultValue={type?.position ?? nextPosition} className={`${field} w-24`} />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50">
          {isNew ? "Aggiungi" : "Salva"}
        </button>
        {type && (
          <button
            type="button"
            disabled={pending}
            className={btn}
            onClick={() => {
              if (!window.confirm("Eliminare questo malus? Le segnalazioni già fatte restano.")) return;
              run(() => deleteMalusType(type.id));
            }}
          >
            Elimina
          </button>
        )}
      </div>
      {message && (
        <p role={isError ? "alert" : "status"} className={`text-sm ${isError ? "text-red-600" : "text-green-700"}`}>
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}

/** Catalog editor: one form per malus type plus an empty one to add. */
export function MalusTypesAdmin({ types }: { types: MalusType[] }) {
  const nextPosition = types.reduce((m, t) => Math.max(m, t.position), 0) + 1;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Malus</h2>
      <p className="text-sm text-zinc-600">I malus che gli invitati possono segnalare. Cambiare o eliminare un malus non tocca le segnalazioni già fatte.</p>
      {types.map((t) => (
        <TypeForm key={`${t.id}-${t.title}-${t.points}-${t.position}`} type={t} nextPosition={nextPosition} />
      ))}
      <TypeForm key={`new-${types.length}`} nextPosition={nextPosition} />
    </section>
  );
}

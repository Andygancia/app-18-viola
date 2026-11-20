"use client";

import { useState } from "react";
import { deleteMalusType, upsertMalusType } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { MalusType } from "@/lib/malus/manage";

const field = "hv-input";
const btn = "hv-btn-quiet";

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
    <form onSubmit={onSubmit} className="hv-card flex flex-col gap-2">
      <input name="title" defaultValue={type?.title ?? ""} placeholder="Nome del malus" maxLength={80} required className={`${field} w-full`} />
      <div className="flex flex-wrap items-center gap-4">
        <label className="hv-label flex items-center gap-2">
          Punti
          <input name="points" type="number" min={1} max={1000} step={1} defaultValue={type?.points ?? 10} required className={`${field} w-24`} />
        </label>
        <label className="hv-label flex items-center gap-2">
          Ordine
          <input name="position" type="number" step={1} defaultValue={type?.position ?? nextPosition} className={`${field} w-24`} />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="hv-btn">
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
        <p role={isError ? "alert" : "status"} className={`text-sm ${isError ? "text-vv-ko" : "text-vv-ok"}`}>
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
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
      <h2 className="hv-section-title">Malus</h2>
      <p className="text-sm text-vv-text2">I malus che gli invitati possono segnalare. Cambiare o eliminare un malus non tocca le segnalazioni già fatte.</p>
      {types.map((t) => (
        <TypeForm key={t.id} type={t} nextPosition={nextPosition} />
      ))}
      <TypeForm key="new" nextPosition={nextPosition} />
    </section>
  );
}

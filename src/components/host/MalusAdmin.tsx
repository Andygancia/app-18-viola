"use client";

import { useState } from "react";
import { assignMalus } from "@/app/host/actions";
import { MalusReviewButtons } from "@/components/host/guest-detail/Actions";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { MalusStatus, MalusType } from "@/lib/malus/manage";
import { formatMalusPoints, malusStatusLabel } from "@/lib/malus/notice";

type Guest = { id: string; label: string };
export type MalusRowData = {
  id: number;
  target: string;
  reporter: string | null;
  title: string;
  points: number;
  note: string | null;
  status: MalusStatus;
  createdAt: string;
  contestedAt: string | null;
  contestNote: string | null;
  /** Penalty this report caused: who pays it and how much (null when none). */
  penaltyTo: string | null;
};

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";

const timeFmt = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});
const time = (iso: string) => timeFmt.format(new Date(iso));

function Row({ r }: { r: MalusRowData }) {
  return (
    <li className="flex flex-col gap-1 py-2 text-sm text-zinc-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">{r.target}</span>
        <span>{r.title}</span>
        <span className="font-semibold">{formatMalusPoints(r.points)}</span>
      </div>
      {r.note && <p className="break-words text-zinc-700">{r.note}</p>}
      {r.contestNote && <p className="break-words text-zinc-700">Nota della contestazione: {r.contestNote}</p>}
      <p className="text-zinc-600">
        Segnalato alle {time(r.createdAt)} da {r.reporter ?? "Host"}
        {r.contestedAt ? ` · contestato alle ${time(r.contestedAt)}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {r.status === "contested" || r.status === "active" ? (
          <MalusReviewButtons id={r.id} status={r.status} />
        ) : (
          <span className="text-zinc-600">
            {malusStatusLabel(r.status)}
            {r.penaltyTo ? ` · penalità ${formatMalusPoints(r.points)} a ${r.penaltyTo}` : ""}
          </span>
        )}
      </div>
    </li>
  );
}

export function MalusAdmin({
  guests,
  types,
  reports,
  warnSavedEvenings,
}: {
  guests: Guest[];
  types: MalusType[];
  reports: MalusRowData[];
  warnSavedEvenings: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickedTypeId, setTypeId] = useState("");
  const typeId = types.some((t) => String(t.id) === pickedTypeId) ? pickedTypeId : String(types[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const { pending, error, run } = useSafeTransition();

  const contested = reports.filter((r) => r.status === "contested");
  const history = reports.filter((r) => r.status !== "contested");
  const allSelected = guests.length > 0 && guests.every((g) => selected.has(g.id));
  const selectedIds = [...selected].filter((id) => guests.some((g) => g.id === id));

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    run(async () => {
      const res = await assignMalus(selectedIds, Number(typeId), note);
      if (res.error) {
        setIsError(true);
        setMessage(res.error);
      } else {
        setIsError(false);
        setMessage("Malus assegnato.");
        setSelected(new Set());
        setNote("");
      }
    });
  }

  return (
    <>
      {warnSavedEvenings && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Attenzione: le modifiche non aggiornano le serate già salvate.
        </p>
      )}

      <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
        <h2 className="font-semibold text-zinc-900">Contestate</h2>
        {contested.length === 0 ? (
          <p className="text-sm text-zinc-600">Nessun malus contestato.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200">
            {contested.map((r) => (
              <Row key={r.id} r={r} />
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
        <h2 className="font-semibold text-zinc-900">Storico</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-600">Nessun malus.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200">
            {history.map((r) => (
              <Row key={r.id} r={r} />
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3">
        <h2 className="font-semibold text-zinc-900">Assegna un malus</h2>
        <label className="flex items-center gap-2 text-sm font-medium text-zinc-900">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(guests.map((g) => g.id)))}
          />
          Tutti
        </label>
        <ul className="flex flex-col gap-1">
          {guests.map((g) => (
            <li key={g.id}>
              <label className="flex items-center gap-2 text-sm text-zinc-900">
                <input type="checkbox" checked={selected.has(g.id)} onChange={() => toggle(g.id)} />
                {g.label}
              </label>
            </li>
          ))}
        </ul>
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
          Malus
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required className={field}>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({formatMalusPoints(t.points)})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
          Nota (facoltativa)
          <input value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </label>
        <button
          type="submit"
          disabled={pending || selectedIds.length === 0 || types.length === 0}
          className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
        >
          Assegna
        </button>
        {types.length === 0 && <p className="text-sm text-zinc-600">Crea prima i malus in Info.</p>}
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
    </>
  );
}

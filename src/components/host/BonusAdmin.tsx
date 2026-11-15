"use client";

import { useState } from "react";
import { awardBonus, revokeBonus } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";

type Guest = { id: string; label: string };
type HistoryRow = { id: number; name: string; points: number; createdAt: string };

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";
const btn = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 disabled:opacity-50";

const timeFmt = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

export function BonusAdmin({ guests, history }: { guests: Guest[]; history: HistoryRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [points, setPoints] = useState("10");
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const { pending, error, run } = useSafeTransition();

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
      const res = await awardBonus(selectedIds, Number(points));
      if (res.error) {
        setIsError(true);
        setMessage(res.error);
      } else {
        setIsError(false);
        setMessage("Bonus assegnato.");
        setSelected(new Set());
      }
    });
  }

  return (
    <>
      <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3">
        <h2 className="font-semibold text-zinc-900">Assegna bonus</h2>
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
          Punti
          <input
            type="number"
            min={1}
            max={1000}
            step={1}
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            required
            className={`${field} w-28`}
          />
        </label>
        <button
          type="submit"
          disabled={pending || selectedIds.length === 0}
          className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
        >
          Assegna
        </button>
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

      <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
        <h2 className="font-semibold text-zinc-900">Storico</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-600">Nessun bonus assegnato.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200">
            {history.map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-2 text-sm text-zinc-900">
                <span className="flex-1">{h.name}</span>
                <span className="font-semibold">+{h.points}</span>
                <span className="text-zinc-600">{timeFmt.format(new Date(h.createdAt))}</span>
                <button
                  type="button"
                  className={btn}
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm("Annullare questo bonus?")) return;
                    setMessage(null);
                    run(() => revokeBonus(h.id));
                  }}
                >
                  Annulla
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </section>
    </>
  );
}

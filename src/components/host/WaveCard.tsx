"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { releaseWaveNow, scheduleWave, upsertWave, type WaveError } from "@/app/host/actions";

export type Wave = {
  id?: number;
  name: string;
  status: "draft" | "scheduled" | "released";
  scheduled_at: string | null;
  released_at: string | null;
  target_mode: "all" | "random";
  target_count: number | null;
  missionCount?: number;
  assignmentCount?: number;
};

const STATUS: Record<Wave["status"], string> = {
  draft: "Bozza",
  scheduled: "Programmata",
  released: "Lanciata",
};

const field = "rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";

const ERRORS: Record<WaveError, string> = {
  scheduled_in_past: "L'orario è già passato",
  phase_not_missions: "Le missioni non sono ancora iniziate",
};

function localLabel(iso: string) {
  return new Date(iso).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
}

export function WaveCard({ wave }: { wave: Wave }) {
  const isNew = wave.id === undefined;
  const readOnly = wave.status === "released";
  const [mode, setMode] = useState(wave.target_mode);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const when = useRef<HTMLInputElement>(null);
  // Dates are formatted after mount: the server renders in UTC, the phone in its own zone.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- time zone is only known after mount
    setMounted(true);
  }, []);

  function run(
    fn: () => Promise<string | { error: WaveError } | void>,
    after?: () => void,
  ) {
    start(async () => {
      try {
        const out = await fn();
        if (out && typeof out === "object") {
          setMsg({ ok: false, text: ERRORS[out.error] });
          return;
        }
        setMsg({ ok: true, text: out || "Fatto" });
        after?.();
      } catch {
        setMsg({ ok: false, text: "Operazione non riuscita" });
      }
    });
  }

  function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const targetMode = fd.get("mode") === "random" ? "random" : "all";
    run(
      async () => {
        await upsertWave({
          id: wave.id,
          name: String(fd.get("name") ?? ""),
          targetMode,
          targetCount: targetMode === "random" ? Number(fd.get("count")) : undefined,
        });
        return "Salvata";
      },
      () => {
        if (isNew) form.reset();
      },
    );
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900">
      <h2 className="font-semibold">
        {isNew ? "Nuova ondata" : wave.name}
        {!isNew && (
          <span className="ml-2 text-sm font-normal text-zinc-600">
            {STATUS[wave.status]}
            {mounted && wave.status === "scheduled" && wave.scheduled_at && ` – ${localLabel(wave.scheduled_at)}`}
            {mounted && wave.status === "released" && wave.released_at && ` – ${localLabel(wave.released_at)}`}
          </span>
        )}
      </h2>
      {!isNew && (
        <p className="text-sm text-zinc-600">
          {wave.missionCount ?? 0} missioni · destinatari:{" "}
          {wave.target_mode === "all" ? "tutti" : `${wave.target_count} a caso`}
          {readOnly && ` · ${wave.assignmentCount ?? 0} assegnazioni`}
        </p>
      )}
      <form onSubmit={onSave} className="flex flex-wrap items-center gap-2">
        <input
          name="name"
          defaultValue={wave.name}
          placeholder="Nome"
          required
          maxLength={80}
          disabled={readOnly}
          className={field}
        />
        <select
          name="mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as "all" | "random")}
          disabled={readOnly}
          className={field}
        >
          <option value="all">Tutti</option>
          <option value="random">N a caso</option>
        </select>
        {mode === "random" && (
          <input
            name="count"
            type="number"
            min={1}
            defaultValue={wave.target_count ?? 1}
            required
            disabled={readOnly}
            aria-label="Numero di destinatari"
            className={`${field} w-24`}
          />
        )}
        {!readOnly && (
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
          >
            Salva
          </button>
        )}
      </form>
      {!isNew && !readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={when}
            type="datetime-local"
            aria-label="Programma per"
            className={field}
          />
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const v = when.current?.value;
              if (!v) return setMsg({ ok: false, text: "Scegli data e ora" });
              run(async () => {
                const r = await scheduleWave(wave.id!, new Date(v).toISOString());
                return r.ok ? "Programmata" : { error: r.error };
              });
            }}
            className="rounded-xl border border-zinc-900 px-4 py-2 disabled:opacity-50"
          >
            Programma
          </button>
          {wave.status === "scheduled" && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await scheduleWave(wave.id!, null);
                  return "Programmazione annullata";
                })
              }
              className="rounded-xl border border-zinc-300 px-4 py-2 disabled:opacity-50"
            >
              Annulla programmazione
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!confirm("Lanciare l'ondata adesso? Le missioni compariranno subito sui telefoni.")) return;
              run(async () => {
                const r = await releaseWaveNow(wave.id!);
                return r.ok ? `Ondata lanciata: ${r.assignments} assegnazioni` : { error: r.error };
              });
            }}
            className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
          >
            Lancia ora
          </button>
        </div>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-800" : "text-red-700"}`}>
          {msg.text}
        </p>
      )}
    </section>
  );
}

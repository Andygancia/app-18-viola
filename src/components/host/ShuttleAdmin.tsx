"use client";

import { useState } from "react";
import {
  setAllShuttle,
  setBackBoardedByHost,
  setGuestShuttle,
  setShuttleMode,
  setShuttleReturnAt,
} from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";
import { formatRomeHmDm, utcIsoToRomeLocal } from "@/lib/access/rome-time";
import type { ShuttleMode, ShuttleTrip } from "@/lib/access/shuttle";

const MODES: { value: ShuttleMode; label: string }[] = [
  { value: "auto", label: "Automatico" },
  { value: "out", label: "Andata" },
  { value: "back", label: "Ritorno" },
  { value: "none", label: "Nessuna" },
];

const TRIP_LABEL: Record<ShuttleTrip, string> = {
  out: "ANDATA",
  back: "RITORNO",
  none: "NESSUN VIAGGIO",
};

const GRID = "grid grid-cols-[minmax(0,1fr)_2.5rem_2.5rem_5rem] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_3.25rem_3.25rem_6.5rem]";

export type ShuttleGuest = {
  id: string;
  label: string;
  out: boolean;
  back: boolean;
  boarded: boolean;
  present: boolean;
};

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  ) : null;
}

function statusSuffix(mode: ShuttleMode, returnAt: string | null): string {
  if (mode !== "auto") return "(manuale)";
  if (!returnAt) return "(automatico · orario del ritorno non impostato)";
  const { hm, dm } = formatRomeHmDm(returnAt);
  return `(automatico · ritorno dalle ${hm} del ${dm})`;
}

function ModeSelector({ mode }: { mode: ShuttleMode }) {
  const { pending, error, run } = useSafeTransition();
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-zinc-900" id="shuttle-trip-label">
        Navetta per l&apos;autista
      </p>
      <div
        role="group"
        aria-labelledby="shuttle-trip-label"
        className="inline-flex max-w-full overflow-hidden rounded-lg border border-zinc-300"
      >
        {MODES.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-pressed={mode === t.value}
            disabled={pending}
            onClick={() => mode !== t.value && run(() => setShuttleMode(t.value))}
            className={`border-l border-zinc-300 px-2.5 py-1.5 text-sm first:border-l-0 disabled:opacity-50 sm:px-3 ${
              mode === t.value ? "bg-zinc-900 text-white" : "bg-white text-zinc-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

function ReturnTimeField({ returnAt }: { returnAt: string | null }) {
  const { pending, error, run } = useSafeTransition();
  const saved = returnAt ? utcIsoToRomeLocal(returnAt) : "";
  const [value, setValue] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  // Re-sync the field when the stored value changes (after save/clear).
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setValue(saved);
  }
  const btn =
    "rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50 border-zinc-300 bg-white text-zinc-900";
  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-zinc-900" htmlFor="shuttle-return-at">
        Ritorno dalle
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="shuttle-return-at"
          type="datetime-local"
          value={value}
          disabled={pending}
          onChange={(e) => setValue(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900"
        />
        <button
          type="button"
          disabled={pending || value === ""}
          onClick={() => run(() => setShuttleReturnAt(value))}
          className="rounded-lg border border-zinc-900 bg-zinc-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          Salva
        </button>
        <button
          type="button"
          disabled={pending || returnAt === null}
          onClick={() => run(() => setShuttleReturnAt(null))}
          className={btn}
        >
          Cancella orario
        </button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

function GuestRow({ guest, trip }: { guest: ShuttleGuest; trip: ShuttleTrip }) {
  const { pending, error, run } = useSafeTransition();
  const box = "h-4 w-4 justify-self-center accent-zinc-900";
  const canBoard = trip === "back" && guest.back;
  return (
    <li className="border-t border-zinc-200 px-3 py-2 text-sm text-zinc-900 first:border-t-0">
      <div className={GRID}>
        <span className="line-clamp-2 min-w-0 break-words" title={guest.label}>
          {guest.label}
        </span>
        <input
          type="checkbox"
          aria-label={`Andata ${guest.label}`}
          className={box}
          checked={guest.out}
          disabled={pending}
          onChange={(e) => run(() => setGuestShuttle(guest.id, { out: e.target.checked }))}
        />
        <input
          type="checkbox"
          aria-label={`Ritorno ${guest.label}`}
          className={box}
          checked={guest.back}
          disabled={pending}
          onChange={(e) => run(() => setGuestShuttle(guest.id, { back: e.target.checked }))}
        />
        <span className="text-center">
          {canBoard ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setBackBoardedByHost(guest.id, !guest.boarded))}
              className="rounded-lg border border-zinc-300 bg-white px-1 py-0.5 text-[11px] leading-tight text-zinc-900 disabled:opacity-50 sm:px-2 sm:py-1 sm:text-xs"
            >
              {guest.boarded ? "Annulla salito" : "Segna salito"}
            </button>
          ) : guest.boarded ? (
            <span className="text-green-800">Salito</span>
          ) : (
            <span className="text-zinc-500">—</span>
          )}
        </span>
      </div>
      <ErrorLine error={error} />
    </li>
  );
}

function BulkButtons() {
  const { pending, error, run } = useSafeTransition();
  const cls =
    "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 disabled:opacity-50";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => run(() => setAllShuttle("out"))} className={cls}>
          Tutti all&apos;andata
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => setAllShuttle("back"))} className={cls}>
          Tutti al ritorno
        </button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

export function ShuttleAdmin({
  mode,
  returnAt,
  trip,
  guests,
}: {
  mode: ShuttleMode;
  returnAt: string | null;
  trip: ShuttleTrip;
  guests: ShuttleGuest[];
}) {
  const outCount = guests.filter((g) => g.out).length;
  const present = guests.filter((g) => g.out && g.present).length;
  const backCount = guests.filter((g) => g.back).length;
  const boarded = guests.filter((g) => g.back && g.boarded).length;
  return (
    <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-zinc-900">Navetta</h2>
        <p className="text-sm text-zinc-700">
          Ora l&apos;autista vede: <strong className="text-zinc-900">{TRIP_LABEL[trip]}</strong>{" "}
          {statusSuffix(mode, returnAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
        <ModeSelector mode={mode} />
        <ReturnTimeField returnAt={returnAt} />
      </div>
      <p className="text-sm font-medium text-zinc-900">
        Andata {outCount} · presenti {present} <span className="mx-1 text-zinc-400">|</span> Ritorno{" "}
        {backCount} · saliti {boarded}
      </p>
      {guests.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-zinc-200">
          <div className={`${GRID} bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-700`}>
            <span>Nome</span>
            <span className="text-center">Andata</span>
            <span className="text-center">Ritorno</span>
            <span className="text-center">Salito</span>
          </div>
          <ul>
            {guests.map((g) => (
              <GuestRow key={g.id} guest={g} trip={trip} />
            ))}
          </ul>
        </div>
      )}
      <BulkButtons />
    </section>
  );
}

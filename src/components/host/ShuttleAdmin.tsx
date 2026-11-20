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
    <p role="alert" className="text-sm text-vv-ko">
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
      <p className="hv-label" id="shuttle-trip-label">
        Navetta per l&apos;autista
      </p>
      <div
        role="group"
        aria-labelledby="shuttle-trip-label"
        className="hv-seg max-w-full"
      >
        {MODES.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-pressed={mode === t.value}
            disabled={pending}
            onClick={() => mode !== t.value && run(() => setShuttleMode(t.value))}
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
  const btn = "hv-btn-quiet hv-btn-sm";
  return (
    <div className="space-y-2">
      <label className="hv-label" htmlFor="shuttle-return-at">
        Ritorno dalle
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="shuttle-return-at"
          type="datetime-local"
          value={value}
          disabled={pending}
          onChange={(e) => setValue(e.target.value)}
          className="hv-input w-auto"
        />
        <button
          type="button"
          disabled={pending || value === ""}
          onClick={() => run(() => setShuttleReturnAt(value))}
          className="hv-btn hv-btn-sm"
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
  const box = "hv-check justify-self-center";
  const canBoard = trip === "back" && guest.back;
  return (
    <li className="border-t border-vv-violet/20 px-3 py-2 text-sm first:border-t-0">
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
              className="hv-btn-quiet hv-btn-sm min-h-0 px-1 py-0.5 text-[11px] leading-tight sm:px-2 sm:py-1 sm:text-xs"
            >
              {guest.boarded ? "Annulla salito" : "Segna salito"}
            </button>
          ) : guest.boarded ? (
            <span className="text-vv-ok">Salito</span>
          ) : (
            <span className="text-vv-text2">—</span>
          )}
        </span>
      </div>
      <ErrorLine error={error} />
    </li>
  );
}

function BulkButtons() {
  const { pending, error, run } = useSafeTransition();
  const cls = "hv-btn-quiet hv-btn-sm";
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
    <section className="hv-card space-y-4">
      <div className="space-y-1">
        <h2 className="hv-section-title">Navetta</h2>
        <p className="text-sm text-vv-text2">
          Ora l&apos;autista vede: <strong className="text-vv-text">{TRIP_LABEL[trip]}</strong>{" "}
          {statusSuffix(mode, returnAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
        <ModeSelector mode={mode} />
        <ReturnTimeField returnAt={returnAt} />
      </div>
      <p className="text-sm font-medium">
        Andata {outCount} · presenti {present} <span className="mx-1 text-vv-text2">|</span> Ritorno{" "}
        {backCount} · saliti {boarded}
      </p>
      {guests.length > 0 && (
        <div className="hv-card-inner overflow-hidden p-0">
          <div className={`${GRID} border-b border-vv-violet/20 px-3 py-2 text-xs font-semibold text-vv-text2`}>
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

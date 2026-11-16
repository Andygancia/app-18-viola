"use client";

import { setBackBoardedByHost, setGuestShuttle, setShuttleMode } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { ShuttleMode, ShuttleTrip } from "@/lib/access/shuttle";

const TRIPS: { value: ShuttleMode; label: string }[] = [
  { value: "auto", label: "Automatico" },
  { value: "none", label: "Nessuna" },
  { value: "out", label: "Andata" },
  { value: "back", label: "Ritorno" },
];

export type ShuttleGuest = {
  id: string;
  label: string;
  out: boolean;
  back: boolean;
  boarded: boolean;
};

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  ) : null;
}

function TripSelector({ trip }: { trip: ShuttleMode }) {
  const { pending, error, run } = useSafeTransition();
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-zinc-900" id="shuttle-trip-label">
        Navetta per l&apos;autista
      </p>
      <div role="group" aria-labelledby="shuttle-trip-label" className="flex gap-2">
        {TRIPS.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-pressed={trip === t.value}
            disabled={pending}
            onClick={() => trip !== t.value && run(() => setShuttleMode(t.value))}
            className={`rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50 ${
              trip === t.value
                ? "border-zinc-900 bg-zinc-900 text-white"
                : "border-zinc-300 bg-white text-zinc-900"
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

function GuestRow({ guest, trip }: { guest: ShuttleGuest; trip: ShuttleTrip }) {
  const { pending, error, run } = useSafeTransition();
  const box = "h-4 w-4 accent-zinc-900";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-200 px-3 py-2 text-sm text-zinc-900 first:border-t-0">
      <span className="min-w-32 flex-1">{guest.label}</span>
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          className={box}
          checked={guest.out}
          disabled={pending}
          onChange={(e) => run(() => setGuestShuttle(guest.id, { out: e.target.checked }))}
        />
        Andata
      </label>
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          className={box}
          checked={guest.back}
          disabled={pending}
          onChange={(e) => run(() => setGuestShuttle(guest.id, { back: e.target.checked }))}
        />
        Ritorno
      </label>
      {trip === "back" && guest.back && (
        <span className="flex items-center gap-2">
          <span className={guest.boarded ? "text-green-800" : "text-zinc-600"}>
            {guest.boarded ? "Salito" : "Non salito"}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => setBackBoardedByHost(guest.id, !guest.boarded))}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1 text-sm text-zinc-900 disabled:opacity-50"
          >
            {guest.boarded ? "Annulla salito" : "Segna salito"}
          </button>
        </span>
      )}
      <ErrorLine error={error} />
    </li>
  );
}

export function ShuttleAdmin({
  mode,
  trip,
  guests,
}: {
  mode: ShuttleMode;
  trip: ShuttleTrip;
  guests: ShuttleGuest[];
}) {
  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-3">
      <TripSelector trip={mode} />
      {guests.length > 0 && (
        <ul className="rounded-lg border border-zinc-200">
          {guests.map((g) => (
            <GuestRow key={g.id} guest={g} trip={trip} />
          ))}
        </ul>
      )}
    </section>
  );
}

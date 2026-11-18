"use client";

import { useEffect, useState } from "react";
import {
  clearGuestAvatar,
  clearGuestNickname,
  createGuest,
  deleteGuest,
  setUserDisabled,
  suggestPin,
  updateGuest,
} from "@/app/host/actions";
import { GUEST_MESSAGES } from "@/lib/auth/messages";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { GuestError, GuestRole } from "@/lib/guests/manage";

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";
const btn = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 disabled:opacity-50";

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  ) : null;
}

export function AddGuestButton({ role, initialPin }: { role: GuestRole; initialPin: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pin, setPin] = useState(initialPin);
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();
  const title = role === "access" ? "Aggiungi accesso" : "Aggiungi invitato";

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  function openDialog() {
    setName("");
    setMessage(null);
    setOpen(true);
    run(async () => setPin(await suggestPin()));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    run(async () => {
      const res = await createGuest({ name, pin, role });
      if (res.ok) {
        setName("");
        setOpen(false);
      } else {
        setMessage(GUEST_MESSAGES[res.error]);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        aria-label={title}
        onClick={openDialog}
        className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-300 bg-white text-base leading-none text-zinc-900"
      >
        +
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={onSubmit}
            className="flex w-full max-w-sm flex-col gap-3 rounded-xl bg-white p-4 text-left font-normal text-zinc-900"
          >
            <h2 className="text-lg font-bold">{title}</h2>
            <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
              Nome
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={40}
                autoFocus
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
              PIN
              <span className="flex gap-2">
                <input
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  required
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  className={`${field} w-24`}
                />
                <button
                  type="button"
                  className={btn}
                  disabled={pending}
                  onClick={() => run(async () => setPin(await suggestPin()))}
                >
                  Nuovo PIN
                </button>
              </span>
            </label>
            <ErrorLine error={message ?? error} />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={pending}
                className="flex-1 rounded-xl border border-zinc-300 px-4 py-2 disabled:opacity-50"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={pending}
                className="flex-1 rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
              >
                Aggiungi
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export type GuestRowData = {
  id: string;
  displayName: string;
  pin: string;
  isHost: boolean;
  hasNickname: boolean;
  hasAvatar: boolean;
  disabled: boolean;
};

/** "Disabilitato" label for disabled non-host accounts. */
export function DisabledBadge() {
  return <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">Disabilitato</span>;
}

export function GuestActions({ guest, onDeleted }: { guest: GuestRowData; onDeleted?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(guest.displayName);
  const [pin, setPin] = useState(guest.pin);
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();

  function save() {
    setMessage(null);
    run(async () => {
      const patch: { id: string; name?: string; pin?: string } = { id: guest.id };
      if (name !== guest.displayName) patch.name = name;
      if (pin !== guest.pin) patch.pin = pin;
      if (patch.name === undefined && patch.pin === undefined) {
        setEditing(false);
        return;
      }
      const res = await updateGuest(patch);
      if (res.ok) setEditing(false);
      else setMessage(GUEST_MESSAGES[res.error as GuestError]);
    });
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Nome" className={field} />
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          inputMode="numeric"
          maxLength={4}
          aria-label="PIN"
          className={`${field} w-24`}
        />
        <div className="flex gap-2">
          <button type="button" className={btn} disabled={pending} onClick={save}>
            Salva
          </button>
          <button type="button" className={btn} disabled={pending} onClick={() => {
              setName(guest.displayName);
              setPin(guest.pin);
              setMessage(null);
              setEditing(false);
            }}
          >
            Annulla
          </button>
        </div>
        <ErrorLine error={message ?? error} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <button type="button" className={btn} onClick={() => setEditing(true)}>
          Modifica
        </button>
        {!guest.isHost && (
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() => {
              if (confirm(`Eliminare ${guest.displayName}? Verranno eliminate anche le sue prove, comprese quelle di gruppo: la squadra potrebbe perdere quei punti.`)) {
                run(async () => {
                  await deleteGuest(guest.id);
                  onDeleted?.();
                });
              }
            }}
          >
            Elimina
          </button>
        )}
        {!guest.isHost && (
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() => {
              const question = guest.disabled
                ? `Riabilitare ${guest.displayName}? Potrà di nuovo entrare con lo stesso nome e PIN.`
                : `Disabilitare ${guest.displayName}? Verrà disconnesso e non potrà più entrare finché non lo riabiliti. I suoi dati restano salvati.`;
              if (confirm(question)) {
                run(async () => {
                  const res = await setUserDisabled(guest.id, !guest.disabled);
                  if (!res.ok) throw new Error(res.error);
                });
              }
            }}
          >
            {guest.disabled ? "Riabilita" : "Disabilita"}
          </button>
        )}
      </div>
      {(guest.hasNickname || guest.hasAvatar) && (
        <div className="flex gap-2">
          {guest.hasNickname && (
            <button
              type="button"
              className={btn}
              disabled={pending}
              onClick={() => {
                if (confirm(`Togliere il soprannome a ${guest.displayName}?`)) {
                  run(() => clearGuestNickname(guest.id));
                }
              }}
            >
              Togli soprannome
            </button>
          )}
          {guest.hasAvatar && (
            <button
              type="button"
              className={btn}
              disabled={pending}
              onClick={() => {
                if (confirm(`Togliere la foto a ${guest.displayName}?`)) {
                  run(() => clearGuestAvatar(guest.id));
                }
              }}
            >
              Togli foto
            </button>
          )}
        </div>
      )}
      <ErrorLine error={error} />
    </div>
  );
}

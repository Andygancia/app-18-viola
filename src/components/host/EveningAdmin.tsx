"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { deleteSavedEvening, saveEvening } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";

function todayLocal(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function subscribeNever(): () => void {
  return () => {};
}

export function SaveEveningForm() {
  const [name, setName] = useState("");
  // Server snapshot is "" (no SSR/UTC mismatch); the phone's local date appears after hydration.
  const today = useSyncExternalStore(subscribeNever, todayLocal, () => "");
  const [edited, setEdited] = useState<string | null>(null);
  const date = edited ?? today;
  const setDate = setEdited;
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    run(async () => {
      const res = await saveEvening({ name, eventDate: date });
      if (res.ok) {
        setName("");
        const missing = res.photosMissing > 0 ? `, ${res.photosMissing} non trovate` : "";
        setMessage(`Serata salvata (${res.guests} invitati, ${res.photos} foto${missing}).`);
      } else {
        setMessage("Controlla nome (1-80 caratteri) e data.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3">
      <h2 className="font-semibold text-zinc-900">Salva serata</h2>
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
        Data
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className={field} />
      </label>
      <button
        type="submit"
        disabled={pending || date === ""}
        className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
      >
        Salva serata
      </button>
      {(message ?? error) && (
        <p role="status" className="text-sm text-zinc-700">
          {message ?? error}
        </p>
      )}
    </form>
  );
}

export function DeleteEveningButton({ id, redirectTo }: { id: number; redirectTo?: string }) {
  const router = useRouter();
  const { pending, error, run } = useSafeTransition();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={pending}
        className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-red-700 disabled:opacity-50"
        onClick={() => {
          if (!confirm("Eliminare questa serata salvata? Non si può annullare.")) return;
          run(async () => {
            await deleteSavedEvening(id);
            if (redirectTo) router.push(redirectTo);
          });
        }}
      >
        Elimina
      </button>
      {error && (
        <span role="alert" className="text-sm text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}

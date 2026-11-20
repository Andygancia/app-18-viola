"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { deleteSavedEvening, saveEvening } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";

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
    <form onSubmit={onSubmit} className="hv-card flex flex-col gap-3">
      <h2 className="hv-section-title">Salva serata</h2>
      <label className="flex flex-col gap-1 hv-label">
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} className="hv-input" />
      </label>
      <label className="flex flex-col gap-1 hv-label">
        Data
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="hv-input" />
      </label>
      <button
        type="submit"
        disabled={pending || date === ""}
        className="hv-btn"
      >
        Salva serata
      </button>
      {(message ?? error) && (
        <p role="status" className="text-sm text-vv-text2">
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
        className="hv-btn-danger hv-btn-sm"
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
        <span role="alert" className="text-sm text-vv-ko">
          {error}
        </span>
      )}
    </span>
  );
}

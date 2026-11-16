"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { resetEvening } from "@/app/host/actions";
import { isResetConfirmed } from "@/lib/evenings/reset";
import { useSafeTransition } from "@/lib/client/safe-action";

export function ResetEvening() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();
  const confirmed = isResetConfirmed(text);

  function close() {
    setOpen(false);
    setText("");
  }

  function onReset() {
    run(async () => {
      const res = await resetEvening(text);
      if (res.ok) {
        setDone(
          res.guestsFailed > 0
            ? "Alcuni invitati non sono stati eliminati: premi di nuovo Reset serata"
            : `Serata azzerata: ${res.guestsRemoved} invitati e ${res.photosRemoved} foto eliminati`,
        );
        close();
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {done && (
        <p role="status" className="text-sm font-medium text-zinc-900">
          {done}
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        className="rounded-xl bg-red-600 px-4 py-2 text-white"
      >
        Reset serata
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reset serata"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="flex w-full max-w-sm flex-col gap-3 rounded-xl bg-white p-4 text-zinc-900">
            <h2 className="text-lg font-bold">Reset serata</h2>
            <p className="text-sm">
              Cancella invitati, PIN, canzoni, foto, squadre, punti e notifiche, e svuota il Piano e la
              fascia oraria. Missioni, regole e serate salvate restano. Hai salvato la serata?
            </p>
            <Link href="/host/evenings" className="text-sm underline">
              Vai a Serate
            </Link>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Scrivi RESET per confermare
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900"
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={close}
                disabled={pending}
                className="flex-1 rounded-xl border border-zinc-300 px-4 py-2 disabled:opacity-50"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={onReset}
                disabled={!confirmed || pending}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2 text-white disabled:opacity-50"
              >
                Azzera tutto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

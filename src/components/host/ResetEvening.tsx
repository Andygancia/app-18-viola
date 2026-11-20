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
        <p role="status" className="text-sm font-medium">
          {done}
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        className="hv-btn-danger self-start"
      >
        Reset serata
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reset serata"
          className="fixed inset-0 z-50 flex items-center justify-center hv-backdrop p-4"
        >
          <div className="hv-dialog flex w-full max-w-sm flex-col gap-3">
            <h2 className="hv-section-title">Reset serata</h2>
            <p className="text-sm">
              Cancella invitati, PIN, canzoni, foto, squadre, punti e notifiche, e svuota il Piano e la
              fascia oraria. Missioni, regole e serate salvate restano. Hai salvato la serata?
            </p>
            <Link href="/host/evenings" className="hv-link text-sm">
              Vai a Serate
            </Link>
            <label className="hv-label flex flex-col gap-1 font-medium">
              Scrivi RESET per confermare
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                className="hv-input"
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-vv-ko">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={close}
                disabled={pending}
                className="hv-btn-quiet flex-1"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={onReset}
                disabled={!confirmed || pending}
                className="hv-btn-danger flex-1"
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

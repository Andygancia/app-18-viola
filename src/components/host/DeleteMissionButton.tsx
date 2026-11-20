"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteMission, missionDeleteInfo } from "@/app/host/actions";

type Info = { recipients: number; proofs: number };

export function DeleteMissionButton({ id, title }: { id: number; title: string }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<Info | "loading" | "failed">("loading");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const reqRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !pending) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, pending]);

  function openDialog() {
    setError(false);
    setInfo("loading");
    setOpen(true);
    const req = ++reqRef.current;
    missionDeleteInfo(id).then(
      (r) => {
        if (req === reqRef.current) setInfo(r);
      },
      () => {
        if (req === reqRef.current) setInfo("failed");
      },
    );
  }

  function confirm() {
    setError(false);
    start(async () => {
      try {
        const res = await deleteMission(id);
        if (res.ok) setOpen(false);
        else setError(true);
      } catch {
        setError(true);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className="hv-btn-danger"
      >
        Elimina
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Eliminare la missione?"
          onClick={(e) => {
            if (e.target === e.currentTarget && !pending) setOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center hv-backdrop p-4"
        >
          <div className="hv-dialog w-full max-w-sm text-left font-normal">
            <h2 className="hv-section-title mb-1">Eliminare la missione?</h2>
            <p className="mb-2 break-words font-semibold">{title}</p>
            {info !== "failed" && (
              <p className="mb-2 text-sm">
                {info === "loading"
                  ? "…"
                  : `Ricevuta ${info.recipients} volte · ${info.proofs} prove inviate.`}
              </p>
            )}
            {typeof info === "object" && info.proofs > 0 && (
              <p className="mb-2 text-sm text-vv-ko">
                I punti già guadagnati con questa missione verranno tolti. Per tenerli, disattivala invece di
                eliminarla.
              </p>
            )}
            {info === "failed" && (
              <p className="mb-2 text-sm text-vv-ko">
                Non riesco a contare le prove: se qualcuno l&apos;ha già completata, i punti guadagnati verranno
                tolti.
              </p>
            )}
            <p className="mb-3 text-sm">L&apos;operazione non si può annullare.</p>
            {error && (
              <p role="alert" className="mb-3 text-sm text-vv-ko">
                Eliminazione non riuscita. Riprova.
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={pending}
                className="hv-btn-quiet flex-1"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={confirm}
                disabled={pending}
                className="hv-btn-danger flex-1"
              >
                {pending ? "Elimino..." : "Elimina"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

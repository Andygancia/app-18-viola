"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { startVote } from "@/app/(guest)/vote-actions";

const MESSAGES = {
  expired: "Missione scaduta",
  closed: "Missioni chiuse",
  inactive: "Missione non attiva",
  failed: "Operazione non riuscita",
} as const;

/** Action area of a vote mission: "Fatto! Fate votare" → confirm → the other guests vote for 2 minutes. */
export function VoteStartButton({ assignmentId }: { assignmentId: number }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Synchronous double-tap guard. */
  const busyRef = useRef(false);

  async function start() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await startVote(assignmentId);
      if (res === "ok" || res === "already") {
        router.refresh();
        return;
      }
      setConfirming(false);
      setError(res === "expired" || res === "closed" || res === "inactive" ? MESSAGES[res] : MESSAGES.failed);
      // Expired/closed/inactive changed the mission on the server: reload so the detail shows it.
      if (res !== "unknown") router.refresh();
    } catch {
      setConfirming(false);
      setError(MESSAGES.failed);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {confirming ? (
        <div role="group" aria-label="Conferma sfida" className="flex flex-col gap-3 rounded-xl border border-vv-violet/35 bg-vv-card2 p-3">
          <p className="text-sm text-vv-text">Avete finito la sfida?</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={start} className="vv-btn flex-1">
              {busy ? "Un attimo..." : "Sì"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="min-h-12 rounded-xl border border-vv-violet/50 px-4 py-3 font-medium text-vv-lilac hover:border-vv-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac disabled:opacity-50"
            >
              Annulla
            </button>
          </div>
        </div>
      ) : (
        <>
          <button type="button" onClick={() => setConfirming(true)} className="vv-btn w-full tracking-[1px]">
            Fatto! Fate votare
          </button>
          <p className="text-center text-xs text-vv-text2">Gli altri invitati voteranno per 2 minuti</p>
        </>
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-vv-ko">
          {error}
        </p>
      )}
    </div>
  );
}

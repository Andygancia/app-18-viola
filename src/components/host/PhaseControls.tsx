"use client";

import { useState, useTransition } from "react";
import { setPhase } from "@/app/host/actions";
import type { Phase } from "@/lib/types";

const LABELS: Record<Phase, string> = {
  arrival: "Arrivo",
  missions: "Missioni in corso",
  finished: "Serata chiusa",
};

export function PhaseControls({ phase }: { phase: Phase }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function run(next: Phase, question: string) {
    if (!confirm(question)) return;
    start(async () => {
      try {
        const summary = await setPhase(next);
        setMessage({
          ok: true,
          text: summary
            ? `Missioni avviate: ${summary.players} invitati, ${summary.groups} squadre, ${summary.assignments} nuove assegnazioni.`
            : "Fase aggiornata.",
        });
      } catch {
        setMessage({ ok: false, text: "Operazione non riuscita. Riprova." });
      }
    });
  }

  return (
    <section className="mt-4 space-y-3 rounded border border-zinc-300 p-4">
      <p>
        Fase attuale: <strong>{LABELS[phase]}</strong>
      </p>
      {phase !== "finished" && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(
                "missions",
                "Avviare le missioni? Verranno assegnate missioni e squadre a tutti gli invitati con check-in.",
              )
            }
            className="min-h-11 rounded bg-zinc-900 px-4 text-white disabled:opacity-50"
          >
            Avvia le missioni
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => run("finished", "Chiudere la serata? Gli invitati non potranno piu inviare prove.")}
            className="min-h-11 rounded border border-zinc-900 px-4 disabled:opacity-50"
          >
            Chiudi la serata
          </button>
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-green-700" : "text-red-600"}>
          {message.text}
        </p>
      )}
    </section>
  );
}

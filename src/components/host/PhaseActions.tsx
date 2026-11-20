"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { setPhase } from "@/app/host/actions";
import type { Phase } from "@/lib/types";

type Action = { to: Phase; label: string; confirm: string; primary?: boolean };

/** One or more phase-change buttons with confirm dialog and an Italian result message. */
export function PhaseActions({ actions }: { actions: Action[] }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function run(a: Action) {
    if (!confirm(a.confirm)) return;
    start(async () => {
      try {
        const summary = await setPhase(a.to);
        if (summary && "error" in summary) {
          setMessage({ ok: false, text: "Non riesco a generare il piano: apri la sezione Piano per vedere il motivo." });
          return;
        }
        setMessage({
          ok: true,
          text: summary
            ? `Missioni avviate: ${summary.players} invitati, ${summary.groups} squadre, ${summary.assignments} nuove assegnazioni.`
            : "Fase aggiornata.",
        });
      } catch (e) {
        unstable_rethrow(e);
        setMessage({ ok: false, text: "Operazione non riuscita. Controlla la connessione e riprova." });
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <button
            key={a.to + a.label}
            type="button"
            disabled={pending}
            onClick={() => run(a)}
            className={a.primary ? "hv-btn" : "hv-btn-quiet"}
          >
            {a.label}
          </button>
        ))}
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-vv-ok" : "text-vv-ko"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

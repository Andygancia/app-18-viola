"use client";

import { useState } from "react";
import { editPlanRow, generatePlan, setPlanWindow, type PlanActionResult } from "@/app/host/actions";
import { utcIsoToRomeLocal } from "@/lib/access/rome-time";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { PlanRowView, PlanView } from "@/lib/plan/manage";

const field = "hv-input w-auto";
const btn = "hv-btn-quiet";
const btnPrimary = "hv-btn";

const STATUS: Record<PlanRowView["status"], { text: string; cls: string }> = {
  planned: { text: "In programma", cls: "hv-badge-muted" },
  waiting: { text: "In attesa", cls: "hv-badge-warn" },
  released: { text: "Partita", cls: "hv-badge-ok" },
  cancelled: { text: "Annullata", cls: "hv-badge-ko" },
};

const ERRORS: Record<string, string> = {
  invalid: "Valori non validi: controlla i campi.",
  not_allowed: "Operazione non consentita.",
  wrong_phase: "Il piano si può generare solo prima dell'avvio delle missioni.",
  already_started: "Il gioco è partito: il piano non si può più rigenerare.",
  leftover_assignments:
    "Ci sono ancora missioni assegnate da una prova precedente. Per toglierle serve «Reset serata» nelle Impostazioni, che cancella anche invitati e PIN: fallo prima di consegnare i PIN.",
  no_window: "Imposta prima la fascia oraria.",
  duplicate: "Quella squadra ha già questa missione.",
  not_found: "Riga non trovata.",
};

const timeFmt = new Intl.DateTimeFormat("it-IT", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

function errorText(res: PlanActionResult): string | null {
  return res.ok ? null : (ERRORS[res.error] ?? ERRORS.invalid);
}

function WindowForm({ plan }: { plan: PlanView }) {
  const [start, setStart] = useState(plan.window.start ? utcIsoToRomeLocal(plan.window.start) : "");
  const [end, setEnd] = useState(plan.window.end ? utcIsoToRomeLocal(plan.window.end) : "");
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (Boolean(start) !== Boolean(end)) {
      setMessage("Compila sia Dalle sia Alle.");
      return;
    }
    run(async () => {
      const res = await setPlanWindow(start || null, end || null);
      setMessage(errorText(res) ?? "Fascia salvata.");
    });
  }

  return (
    <form onSubmit={save} className="hv-card flex flex-col gap-3">
      <h2 className="hv-section-title">Fascia oraria</h2>
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 text-sm">
          Dalle
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className={field} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          Alle
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className={field} />
        </label>
      </div>
      <button type="submit" disabled={pending} className={`${btn} self-start`}>
        Salva fascia
      </button>
      {(message || error) && (
        <p role="status" className="text-sm text-vv-text2">
          {error ?? message}
        </p>
      )}
    </form>
  );
}

function Row({ row, plan }: { row: PlanRowView; plan: PlanView }) {
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(utcIsoToRomeLocal(row.plannedAt));
  const [recipient, setRecipient] = useState<string>(
    row.target === "user" || row.target === "duel" ? (row.userId ?? "") : row.target === "group" ? String(row.groupId ?? "") : "",
  );
  const [recipient2, setRecipient2] = useState<string>(row.userId2 ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();
  const status = STATUS[row.status];
  const editable = row.status === "planned" || row.status === "waiting";

  function save() {
    const patch: { plannedLocal?: string; userId?: string; userId2?: string; groupId?: number } = {};
    if (time !== utcIsoToRomeLocal(row.plannedAt)) patch.plannedLocal = time;
    if (row.canChangeRecipient && (row.target === "user" || row.target === "duel") && recipient && recipient !== row.userId) {
      patch.userId = recipient;
    }
    if (row.canChangeRecipient && row.target === "duel" && recipient2 && recipient2 !== row.userId2) {
      patch.userId2 = recipient2;
    }
    if (row.canChangeRecipient && row.target === "group" && recipient && Number(recipient) !== row.groupId) {
      patch.groupId = Number(recipient);
    }
    run(async () => {
      const res = await editPlanRow(row.id, patch);
      const err = errorText(res);
      setMessage(err);
      if (!err) setEditing(false);
    });
  }

  return (
    <li className="hv-card flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words">{row.missionTitle}</p>
          <p className="text-sm text-vv-text2">
            {timeFmt.format(new Date(row.plannedAt))} · {row.recipientLabel}
          </p>
        </div>
        <span className={`hv-badge ${status.cls} shrink-0`}>{status.text}</span>
      </div>
      {editable && !editing && (
        <button type="button" onClick={() => setEditing(true)} className={`${btn} self-start`}>
          Modifica
        </button>
      )}
      {editing && (
        <div className="flex flex-col gap-2">
          <input
            type="datetime-local"
            aria-label="Orario"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={field}
          />
          {row.target === "user" && row.canChangeRecipient && (
            <select aria-label="Destinatario" value={recipient} onChange={(e) => setRecipient(e.target.value)} className={field}>
              {row.userId && !(row.allowedGuests ?? []).some((g) => g.id === row.userId) && (
                <option value={row.userId}>{row.recipientLabel}</option>
              )}
              {(row.allowedGuests ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          )}
          {row.target === "duel" && row.canChangeRecipient && (
            <>
              <select aria-label="Primo duellante" value={recipient} onChange={(e) => setRecipient(e.target.value)} className={field}>
                {row.userId && !(row.allowedGuests ?? []).some((g) => g.id === row.userId) && (
                  <option value={row.userId}>Ospite non ammesso</option>
                )}
                {(row.allowedGuests ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
              <select aria-label="Secondo duellante" value={recipient2} onChange={(e) => setRecipient2(e.target.value)} className={field}>
                {row.userId2 && !(row.allowedGuests ?? []).some((g) => g.id === row.userId2) && (
                  <option value={row.userId2}>Ospite non ammesso</option>
                )}
                {(row.allowedGuests ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </>
          )}
          {row.target === "group" && row.canChangeRecipient && (
            <select aria-label="Destinatario" value={recipient} onChange={(e) => setRecipient(e.target.value)} className={field}>
              {row.groupId !== null && !plan.teams.some((t) => t.id === row.groupId) && (
                <option value={row.groupId}>{row.recipientLabel}</option>
              )}
              {plan.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={save} className={btnPrimary}>
              Salva
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setEditing(false);
                setMessage(null);
              }}
              className={btn}
            >
              Annulla
            </button>
          </div>
        </div>
      )}
      {(message || error) && (
        <p role="alert" className="text-sm text-vv-ko">
          {error ?? message}
        </p>
      )}
    </li>
  );
}

function PointsSummary({ plan }: { plan: PlanView }) {
  const { level, guests } = plan.points;
  const max = Math.max(0, ...guests.map((g) => g.points));
  const below = guests.filter((g) => g.points < max);
  return (
    <section className="hv-card flex flex-col gap-2">
      <h2 className="hv-section-title">Punti ottenibili</h2>
      {level !== null && <p className="text-sm text-vv-text2">Livello comune: {level} punti</p>}
      {guests.map((g) => (
        <p key={g.id} className="text-sm">
          <span className="font-medium">{g.label}</span>: {g.points}
        </p>
      ))}
      {below.length > 0 && (
        <div role="status" className="hv-note-warn flex flex-col gap-1">
          <p>Non tutti hanno gli stessi punti ottenibili.</p>
          <p>{below.map((g) => `${g.label} −${max - g.points}`).join(", ")}</p>
          <p>
            {plan.locked
              ? "A fine serata usa «Bilancia punti» nella pagina Punti."
              : "Aggiungi una missione e rigenera il piano, oppure usa «Bilancia punti» a fine serata."}
          </p>
        </div>
      )}
    </section>
  );
}

export function PlanAdmin({ plan }: { plan: PlanView }) {
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();
  const generated = plan.generatedAt !== null;

  function generate() {
    if (generated && !window.confirm("Rigenerare il piano? Le modifiche fatte a mano andranno perse.")) return;
    setMessage(null);
    run(async () => {
      const res = await generatePlan();
      setMessage(errorText(res));
    });
  }

  return (
    <>
      <WindowForm plan={plan} />
      {plan.windowPassed && plan.phase === "arrival" && (
        <p role="status" className="hv-note-warn">
          La fascia oraria è già passata: aggiornala prima di avviare le missioni.
        </p>
      )}

      {plan.locked ? (
        <p role="status" className="hv-note-info">
          Il gioco è partito: il piano non si può più rigenerare.
        </p>
      ) : (
        <>
          {plan.stale && (
            <p role="status" className="hv-note-warn">
              Piano non aggiornato: rigenera.
            </p>
          )}
          <button type="button" disabled={pending} onClick={generate} className={`${btnPrimary} self-start`}>
            {generated ? "Rigenera" : "Genera missioni"}
          </button>
        </>
      )}
      {(message || error) && (
        <p role="alert" className="text-sm text-vv-ko">
          {error ?? message}
        </p>
      )}

      {generated && (
        <>
          <p className="text-sm text-vv-text2">
            {plan.counts.scheduled} missioni in programma · {plan.counts.released} partite · {plan.counts.cancelled} annullate
          </p>
          <ul className="flex flex-col gap-2">
            {plan.rows.map((r) => (
              <Row key={`${r.id}-${r.plannedAt}-${r.userId}-${r.userId2}-${r.groupId}-${r.status}`} row={r} plan={plan} />
            ))}
          </ul>
          <PointsSummary plan={plan} />
          <section className="hv-card flex flex-col gap-2">
            <h2 className="hv-section-title">Squadre</h2>
            {plan.teams.map((t) => (
              <p key={t.id} className="text-sm">
                <span className="font-medium">{t.name}</span>: {t.members.map((m) => m.label).join(", ") || "nessuno"}
              </p>
            ))}
          </section>
        </>
      )}
    </>
  );
}

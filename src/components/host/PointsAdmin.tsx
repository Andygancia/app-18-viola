"use client";

import { useState } from "react";
import { applyBalance, assignMalus, awardBonus, previewBalance, revokeBonus } from "@/app/host/actions";
import { Chevron } from "@/components/host/Chevron";
import { MalusReviewButtons } from "@/components/host/guest-detail/Actions";
import { formatTime } from "@/lib/format/time";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { MalusType } from "@/lib/malus/manage";
import { formatMalusPoints, malusStatusLabel } from "@/lib/malus/notice";
import { contestFlag, type BonusHistoryRow, type MalusRowData, type PointsHistoryItem } from "@/lib/points/history";

type Guest = { id: string; label: string };
type Mode = "bonus" | "malus";

const field = "hv-input";
const btn = "hv-btn-quiet hv-btn-sm";

const time = formatTime;

function Triangle({ r }: { r: MalusRowData }) {
  const flag = contestFlag(r);
  if (!flag) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-4 w-4 ${flag === "pending" ? "text-vv-warn" : "text-vv-text2"}`}
      role="img"
      aria-label={flag === "pending" ? "Contestato" : "Contestazione decisa"}
    >
      <path d="M12 2.5 22.5 21h-21z" fill="currentColor" />
      <path d="M12 9v5" stroke="#0b0711" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17.4" r="1.2" fill="#0b0711" />
    </svg>
  );
}

function BonusActions({ row }: { row: BonusHistoryRow }) {
  const { pending, error, run } = useSafeTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={btn}
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Annullare questo bonus?")) return;
          run(() => revokeBonus(row.id));
        }}
      >
        Annulla
      </button>
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
    </div>
  );
}

function MalusDetails({ r }: { r: MalusRowData }) {
  return (
    <>
      {r.note && <p className="break-words text-vv-text2">{r.note}</p>}
      <p className="text-vv-text2">
        Segnalato alle {time(r.createdAt)} da {r.reporter ?? "Host"}
      </p>
      {r.contestedAt && <p className="text-vv-text2">Contestato alle {time(r.contestedAt)}</p>}
      {r.contestNote && <p className="break-words text-vv-text2">Nota della contestazione: {r.contestNote}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {r.status === "contested" || r.status === "active" ? (
          <>
            <span className="text-vv-text2">{malusStatusLabel(r.status)}</span>
            <MalusReviewButtons id={r.id} status={r.status} />
          </>
        ) : (
          <span className="text-vv-text2">
            {malusStatusLabel(r.status)}
            {r.penaltyTo ? ` · penalità ${formatMalusPoints(r.points)} a ${r.penaltyTo}` : ""}
          </span>
        )}
      </div>
    </>
  );
}

function HistoryRow({ item, open, onToggle }: { item: PointsHistoryItem; open: boolean; onToggle: () => void }) {
  const isBonus = item.kind === "bonus";
  const name = isBonus ? item.row.name : item.row.target;
  const title = isBonus ? (item.row.kind === "balance" ? "Bilanciamento" : "Bonus") : item.row.title;
  const panelId = `panel-${item.key}`;
  return (
    <li className="py-1 text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        className="flex w-full min-w-0 items-center gap-2 py-1 text-left"
      >
        <span className="flex w-4 shrink-0 items-center justify-center">
          {item.kind === "malus" && <Triangle r={item.row} />}
        </span>
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold">{name}</span> <span>{title}</span>
        </span>
        {isBonus ? (
          <span className="shrink-0 font-semibold text-vv-ok">+{item.row.points}</span>
        ) : (
          <span
            className={`shrink-0 font-semibold ${item.row.status === "annulled" ? "line-through text-vv-text2" : ""}`}
          >
            {formatMalusPoints(item.row.points)}
          </span>
        )}
        <span className="shrink-0 text-vv-text2">{time(item.createdAt)}</span>
        <Chevron open={open} />
      </button>
      {open && (
        <div id={panelId} className="flex flex-col gap-1 pb-2 pl-6">
          <p className="break-words font-semibold">
            {name} · {title}
          </p>
          {item.kind === "bonus" ? <BonusActions row={item.row} /> : <MalusDetails r={item.row} />}
        </div>
      )}
    </li>
  );
}

export function PointsAdmin({
  guests,
  types,
  history,
  warnSavedEvenings,
  phase,
  leaderboardVisible,
}: {
  guests: Guest[];
  types: MalusType[];
  history: PointsHistoryItem[];
  warnSavedEvenings: boolean;
  phase?: string;
  leaderboardVisible: boolean;
}) {
  const [mode, setMode] = useState<Mode>("bonus");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [points, setPoints] = useState("10");
  const [pickedTypeId, setTypeId] = useState("");
  const typeId = types.some((t) => String(t.id) === pickedTypeId) ? pickedTypeId : String(types[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const { pending, error, run } = useSafeTransition();
  const [balanceMsg, setBalanceMsg] = useState<string | null>(null);
  const balanceT = useSafeTransition();

  const allSelected = guests.length > 0 && guests.every((g) => selected.has(g.id));
  const selectedIds = [...selected].filter((id) => guests.some((g) => g.id === id));
  const noTypes = mode === "malus" && types.length === 0;

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function toggleExpanded(key: string) {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded(next);
  }

  function switchMode(m: Mode) {
    setMode(m);
    setMessage(null);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    run(async () => {
      const res =
        mode === "bonus"
          ? await awardBonus(selectedIds, Number(points))
          : await assignMalus(selectedIds, Number(typeId), note);
      if (res.error) {
        setIsError(true);
        setMessage(res.error);
      } else {
        setIsError(false);
        setMessage(mode === "bonus" ? "Bonus assegnato." : "Malus assegnato.");
        setSelected(new Set());
        if (mode === "malus") setNote("");
      }
    });
  }

  function onBalance() {
    setBalanceMsg(null);
    balanceT.run(async () => {
      const credits = await previewBalance();
      if (credits.length === 0) {
        setBalanceMsg("Tutti hanno già gli stessi punti ottenibili.");
        return;
      }
      const summary = credits.map((c) => `${c.label} +${c.points}`).join("\n");
      const warn =
        warnSavedEvenings || leaderboardVisible
          ? "\n\nLa serata è già salvata o la classifica è già visibile: punti e classifica cambieranno."
          : "";
      if (!window.confirm(`Bilancia punti:\n${summary}${warn}`)) return;
      const res = await applyBalance();
      if ("error" in res) {
        setBalanceMsg(res.error);
        return;
      }
      const { credited } = res;
      setBalanceMsg(`Bilanciamento accreditato a ${credited} ${credited === 1 ? "invitato" : "invitati"}.`);
    });
  }

  const seg = (m: Mode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === m}
      onClick={() => switchMode(m)}
      className="flex-1"
    >
      {label}
    </button>
  );

  return (
    <>
      {warnSavedEvenings && (
        <p role="alert" className="hv-note-warn">
          Attenzione: le modifiche non aggiornano le serate già salvate.
        </p>
      )}

      <form onSubmit={onSubmit} className="hv-card flex flex-col gap-3">
        <div className="hv-seg flex w-full">
          {seg("bonus", "Bonus")}
          {seg("malus", "Malus")}
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="hv-check"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(guests.map((g) => g.id)))}
          />
          Tutti
        </label>
        <ul className="flex flex-col gap-1">
          {guests.map((g) => (
            <li key={g.id}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="hv-check" checked={selected.has(g.id)} onChange={() => toggle(g.id)} />
                <span className="min-w-0 truncate">{g.label}</span>
              </label>
            </li>
          ))}
        </ul>
        {mode === "bonus" ? (
          <label className="hv-label flex flex-col gap-1">
            Punti
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              required
              className={`${field} w-28`}
            />
          </label>
        ) : (
          <>
            <label className="hv-label flex flex-col gap-1">
              Malus
              <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required className={field}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({formatMalusPoints(t.points)})
                  </option>
                ))}
              </select>
            </label>
            <label className="hv-label flex flex-col gap-1">
              Nota (facoltativa)
              <input value={note} onChange={(e) => setNote(e.target.value)} className={field} />
            </label>
          </>
        )}
        <button
          type="submit"
          disabled={pending || selectedIds.length === 0 || noTypes}
          className="hv-btn"
        >
          Assegna
        </button>
        {noTypes && <p className="text-sm text-vv-text2">Crea prima i malus in Info.</p>}
        {message && (
          <p role={isError ? "alert" : "status"} className={`text-sm ${isError ? "text-vv-ko" : "text-vv-ok"}`}>
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-vv-ko">
            {error}
          </p>
        )}
      </form>

      {phase === "finished" && (
        <section className="hv-card flex flex-col gap-2">
          <button type="button" className="hv-btn" disabled={balanceT.pending} onClick={onBalance}>
            Bilancia punti
          </button>
          {balanceMsg && (
            <p role="status" className="text-sm text-vv-text2">
              {balanceMsg}
            </p>
          )}
          {balanceT.error && (
            <p role="alert" className="text-sm text-vv-ko">
              {balanceT.error}
            </p>
          )}
        </section>
      )}

      <section className="hv-card flex flex-col gap-2">
        <h2 className="hv-section-title">Storico</h2>
        {history.length === 0 ? (
          <p className="text-sm text-vv-text2">Nessun bonus o malus.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-vv-violet/20">
            {history.map((item) => (
              <HistoryRow
                key={item.key}
                item={item}
                open={expanded.has(item.key)}
                onToggle={() => toggleExpanded(item.key)}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { reportMalus } from "@/app/(guest)/malus/actions";
import { Avatar } from "@/components/Avatar";
import { IconCheck } from "@/components/vv/icons";
import { NETWORK_ERROR } from "@/lib/client/safe-action";
import type { MalusType } from "@/lib/malus/manage";
import { formatMalusPoints } from "@/lib/malus/notice";

export type MalusTarget = { id: string; label: string; avatarUrl: string | null };

const CLOSED = "Le segnalazioni sono aperte solo durante le missioni.";

/** "Segnala" card: pick a guest, pick a malus, optional note. Disabled outside the missions phase. */
export function MalusReportForm({
  targets,
  types,
  open,
}: {
  targets: MalusTarget[];
  types: MalusType[];
  open: boolean;
}) {
  const [targetId, setTargetId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get("note") ?? "");
    setOk(false);
    start(async () => {
      try {
        const res = await reportMalus({ targetId, malusTypeId: Number(typeId), note });
        if (res.error) {
          setError(res.error);
        } else {
          setError(null);
          setOk(true);
          setTargetId("");
          setTypeId("");
          formRef.current?.reset();
        }
      } catch (err) {
        unstable_rethrow(err);
        setError(NETWORK_ERROR);
      }
    });
  }

  return (
    <section className="vv-card flex flex-col gap-3">
      <h2 className="vv-label">Segnala</h2>
      {!open && <p className="text-sm text-vv-text2">{CLOSED}</p>}
      <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3">
        <fieldset disabled={!open || pending} className="flex flex-col gap-3 disabled:opacity-60">
          <legend className="mb-2 text-sm text-vv-text2">Chi ha infranto la regola?</legend>
          <div
            role="radiogroup"
            aria-label="Chi ha infranto la regola?"
            className="flex max-h-60 flex-col gap-1.5 overflow-y-auto"
          >
            {targets.map((t) => (
              <label
                key={t.id}
                className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 ${
                  targetId === t.id
                    ? "border-vv-violet bg-vv-violet/20 shadow-[0_0_12px_rgb(168_85_247/0.35)]"
                    : "border-[#2c1f3d]"
                }`}
              >
                <input
                  type="radio"
                  name="target"
                  value={t.id}
                  checked={targetId === t.id}
                  onChange={() => setTargetId(t.id)}
                  className="sr-only"
                />
                <Avatar url={t.avatarUrl} name={t.label} tone="vv" />
                <span className="min-w-0 flex-1 break-words text-[15px] text-vv-text">{t.label}</span>
                {targetId === t.id && <IconCheck size={18} className="shrink-0 text-vv-violet" />}
              </label>
            ))}
          </div>
          <select
            name="malus"
            aria-label="Malus"
            value={typeId}
            onChange={(e) => setTypeId(e.target.value)}
            className="vv-input"
          >
            <option value="">Scegli il malus</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({formatMalusPoints(t.points)})
              </option>
            ))}
          </select>
          <textarea
            name="note"
            aria-label="Nota (facoltativa)"
            placeholder="Nota (facoltativa)"
            maxLength={200}
            rows={2}
            className="vv-input"
          />
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-vv-ko">
            {error}
          </p>
        )}
        {ok && (
          <p role="status" className="text-sm text-vv-ok">
            Segnalazione inviata
          </p>
        )}
        <button type="submit" disabled={!open || pending || !targetId || !typeId} className="vv-btn w-full">
          Segnala
        </button>
      </form>
    </section>
  );
}

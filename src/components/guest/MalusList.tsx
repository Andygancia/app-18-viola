"use client";

import { contestMalus } from "@/app/(guest)/malus/actions";
import { useSafeTransition } from "@/lib/client/safe-action";
import type { MyMalusPenaltyRow, MyMalusRow } from "@/lib/malus/manage";
import { formatMalusPoints, malusPenaltyText, malusStatusLabel } from "@/lib/malus/notice";
import { useEffect, useRef, useState } from "react";

const timeFmt = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

const LINK =
  "-my-1 self-start py-2 text-sm text-vv-lilac/80 underline underline-offset-4 decoration-vv-lilac/40 hover:text-vv-lilac focus-visible:outline-2 focus-visible:outline-vv-lilac disabled:opacity-50";

const LINK_INLINE = LINK.replace("-my-1 self-start ", "");

function Row({ m, canContest }: { m: MyMalusRow; canContest: boolean }) {
  const { pending, error, run } = useSafeTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const contestRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!open && refocus.current) {
      refocus.current = false;
      contestRef.current?.focus();
    }
  }, [open]);
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-[15px] font-medium text-vv-text">{m.title}</span>
        <span className="shrink-0 font-vv-mono font-semibold text-vv-ko">{formatMalusPoints(m.points)}</span>
      </div>
      {m.note && <p className="break-words text-sm text-vv-text2">{m.note}</p>}
      <p className="flex items-center gap-2 font-vv-mono text-[11px] tracking-[0.5px] text-vv-text2">
        <span>{timeFmt.format(new Date(m.created_at))}</span>
        <span aria-hidden="true">·</span>
        <span>{malusStatusLabel(m.status)}</span>
      </p>
      {canContest && m.status === "active" && !done && !open && (
        <button
          ref={contestRef}
          type="button"
          onClick={() => setOpen(true)}
          className={LINK}
        >
          Contesta
        </button>
      )}
      {canContest && m.status === "active" && !done && open && (
        <div className="flex flex-col gap-2">
          <textarea
            aria-label="Perché lo contesti? (facoltativo)"
            placeholder="Perché lo contesti? (facoltativo)"
            autoFocus
            disabled={pending}
            maxLength={200}
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="vv-input"
          />
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const res = await contestMalus(m.id, text);
                  if (res.error) setMessage(res.error);
                  else {
                    setMessage(null);
                    setDone(true);
                  }
                })
              }
              className="vv-btn"
            >
              Invia contestazione
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                refocus.current = true;
                setOpen(false);
                setText("");
                setMessage(null);
              }}
              className={LINK_INLINE}
            >
              Annulla
            </button>
          </div>
        </div>
      )}
      {done && <p className="text-sm text-vv-ok">Contestazione inviata all&apos;host</p>}
      {(message ?? error) && (
        <p role="alert" className="text-sm text-vv-ko">
          {message ?? error}
        </p>
      )}
    </li>
  );
}

/** The caller's own malus, newest first (as returned by my_malus). */
export function MalusList({
  items,
  penalties = [],
  canContest,
}: {
  items: MyMalusRow[];
  penalties?: MyMalusPenaltyRow[];
  canContest: boolean;
}) {
  return (
    <section className="vv-card flex flex-col gap-1">
      <h2 className="vv-label">I miei malus</h2>
      {items.length === 0 && penalties.length === 0 ? (
        <p className="text-sm text-vv-text2">Nessun malus, bravo!</p>
      ) : (
        <ul className="flex flex-col divide-y divide-[#2c1f3d]">
          {items.map((m) => (
            <Row key={m.id} m={m} canContest={canContest} />
          ))}
          {penalties.map((p) => (
            <li key={`p${p.id}`} className="flex flex-col gap-1 py-3">
              <span className="break-words text-[15px] font-medium text-vv-ko">{malusPenaltyText(p)}</span>
              <span className="font-vv-mono text-[11px] tracking-[0.5px] text-vv-text2">
                {timeFmt.format(new Date(p.created_at))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

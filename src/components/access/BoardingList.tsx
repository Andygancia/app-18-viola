"use client";

import { useRef, useState, type ReactNode } from "react";
import { setBackBoardedByDriver } from "@/app/accesso/actions";

type Entry = { id: string; label: string };

const byLabel = (a: Entry, b: Entry) => a.label.localeCompare(b.label, "it");

function Block({
  title,
  entries,
  empty,
  dot,
  onTap,
}: {
  title: string;
  entries: Entry[];
  empty: string;
  dot: "ok" | "warn";
  onTap: (e: Entry) => void;
}) {
  const dotClass = dot === "ok" ? "bg-vv-ok" : "bg-vv-warn";
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-vv-mono text-xs tracking-widest text-vv-text2">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-vv-text2">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onTap(e)}
                className="flex w-full items-center gap-3 rounded-xl bg-vv-card px-4 py-3 text-left font-vv-sans text-base text-vv-text active:opacity-70"
              >
                <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dotClass}`} />
                {e.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Return-trip list: tap a name to toggle boarding. Optimistic; rolls back on error. */
export function BoardingList({
  pending,
  done,
  heading,
}: {
  pending: Entry[];
  done: Entry[];
  heading: ReactNode;
}) {
  // id -> boarded state the driver last asked for; absent = follow the server props.
  const [desired, setDesired] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  // id -> boarded state last confirmed (or props state when idle); inflight set guards double taps.
  const inflight = useRef<Map<string, boolean>>(new Map());
  const latest = useRef<Record<string, boolean>>({});

  const all = [
    ...pending.map((e) => ({ ...e, serverBoarded: false })),
    ...done.map((e) => ({ ...e, serverBoarded: true })),
  ];
  const isBoarded = (e: { id: string; serverBoarded: boolean }) => desired[e.id] ?? e.serverBoarded;
  const boardedList = all.filter(isBoarded).sort(byLabel);
  const waitingList = all.filter((e) => !isBoarded(e)).sort(byLabel);

  async function send(id: string, target: boolean, serverBoarded: boolean) {
    inflight.current.set(id, target);
    let failed = false;
    try {
      const r = await setBackBoardedByDriver(id, target);
      failed = r.error !== null;
    } catch {
      failed = true;
    }
    inflight.current.delete(id);
    if (failed) {
      delete latest.current[id];
      setDesired((d) => {
        const n = { ...d };
        delete n[id];
        return n;
      });
      setError("Non riuscito, riprova.");
      return;
    }
    const want = latest.current[id];
    if (want !== undefined && want !== target) {
      // The driver tapped again while this request was running: send the final state.
      await send(id, want, serverBoarded);
      return;
    }
    delete latest.current[id];
    setDesired((d) => {
      const n = { ...d };
      delete n[id];
      return n;
    });
  }

  function tap(e: { id: string; serverBoarded: boolean }) {
    setError(null);
    const next = !isBoarded(e);
    latest.current[e.id] = next;
    setDesired((d) => ({ ...d, [e.id]: next }));
    if (inflight.current.has(e.id)) return;
    void send(e.id, next, e.serverBoarded);
  }

  const find = (id: string) => all.find((e) => e.id === id)!;

  return (
    <>
      <header className="flex flex-col gap-1">
        {heading}
        <p className="font-vv-mono text-sm tracking-widest text-vv-text">
          RITORNO · {boardedList.length} SALITI · {waitingList.length} NON ANCORA SALITI
        </p>
      </header>
      {error ? (
        <p role="alert" className="font-vv-sans text-sm text-vv-warn">
          {error}
        </p>
      ) : null}
      <Block
        title="NON ANCORA SALITI"
        entries={waitingList}
        empty="Nessuno da aspettare."
        dot="warn"
        onTap={(e) => tap(find(e.id))}
      />
      <Block
        title="SALITI"
        entries={boardedList}
        empty="Ancora nessuno."
        dot="ok"
        onTap={(e) => tap(find(e.id))}
      />
    </>
  );
}

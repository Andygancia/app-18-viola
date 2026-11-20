"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { IconCheck, IconChevron, IconClock } from "@/components/vv/icons";
import { DifficultyDots } from "@/components/vv/DifficultyDots";
import { useServerNow } from "@/lib/client/use-server-now";
import { formatClock, kindLabel, timerStage, type TimerStage } from "@/lib/missions/active";
import {
  filterCounts,
  filterMissions,
  missionNumber,
  type MissionFilter,
} from "@/lib/missions/filters";
import { archiveLabel, missionOutcome, pendingLabel, type MissionOutcome } from "@/lib/missions/detail";
import type { MissionCard } from "@/lib/missions/load";
import type { Phase } from "@/lib/types";

const CHIPS: { f: MissionFilter; label: string }[] = [
  { f: "attive", label: "ATTIVE" },
  { f: "revisione", label: "IN REVISIONE" },
  { f: "archivio", label: "ARCHIVIO" },
];

const CLOCK_COLOR: Record<TimerStage, string> = {
  normal: "text-vv-text",
  warn: "text-vv-warn",
  danger: "text-vv-ko",
  final: "text-vv-ko",
  expired: "text-vv-ko",
};

const ARCHIVE_COLOR: Record<MissionOutcome, string> = {
  completata: "text-vv-ok",
  rifiutata: "text-vv-ko/80",
  scaduta: "text-vv-ko/80",
  "non-disponibile": "text-vv-text2",
  "duello-vinto": "text-vv-ok",
  "duello-perso": "text-vv-ko/80",
  "non-superata": "text-vv-ko/80",
};

function CardRow({ m, filter, nowMs, teamName }: { m: MissionCard; filter: MissionFilter; nowMs: number; teamName: string | null }) {
  const rejected = m.status === "rejected" && filter === "attive";
  const remaining = m.expiresAt ? Date.parse(m.expiresAt) - nowMs : null;

  let border = "border-transparent";
  if (filter === "attive") {
    border = rejected
      ? "border-vv-ko"
      : m.kind === "group"
        ? "border-vv-fuchsia/60"
        : "border-vv-violet shadow-[0_0_14px_rgb(168_85_247/0.3)]";
  } else if (filter === "revisione") {
    border = "border-vv-warn/70";
  }

  let status: ReactNode = null;
  if (rejected) {
    status = (
      <span className="flex items-center gap-1.5 text-vv-ko">
        <span aria-hidden="true">✕</span>RIFIUTATA · RIPROVA
      </span>
    );
  } else if (filter === "revisione") {
    status = (
      <span className="flex items-center gap-1.5 text-vv-warn">
        <IconClock size={14} />{m.vote ? pendingLabel(m) : "IN REVISIONE"}
      </span>
    );
  } else if (filter === "archivio") {
    const outcome = missionOutcome(m, nowMs);
    status = (
      <span className={`flex items-center gap-1.5 ${ARCHIVE_COLOR[outcome]}`}>
        {outcome === "completata" && <IconCheck size={14} />}
        {archiveLabel(m, nowMs)}
      </span>
    );
  }

  const showClock = filter === "attive" && !rejected && remaining !== null;

  return (
    <li>
      <Link
        href={`/missioni/${m.assignmentId}`}
        className={`flex items-center gap-2.5 rounded-[14px] border bg-vv-card px-3 py-[11px] ${border} ${filter === "archivio" ? "opacity-90" : ""}`}
        data-testid="mission-row"
      >
        <span className="min-w-0 flex-1">
          <span
            className={`block font-vv-mono text-[10px] uppercase tracking-[1.5px] ${m.kind === "group" ? "text-vv-fuchsia" : "text-vv-violet"}`}
          >
            {kindLabel(m.kind, teamName)}
            <span className="text-vv-text2"> {missionNumber(m.assignmentId)}</span>
          </span>
          {m.duel?.opponent && (
            <span className="block font-vv-mono text-[10px] uppercase tracking-[1.5px] text-vv-violet">
              CONTRO {m.duel.opponent}
            </span>
          )}
          <span className="my-[3px] block font-display text-[15px] font-bold leading-snug text-vv-text">
            {m.title}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-vv-mono text-[10px] tracking-[1px]">
            {showClock && (
              <span className={`inline-flex items-center gap-1 tabular-nums ${CLOCK_COLOR[timerStage(remaining)]}`}>
                <IconClock size={13} />
                <span className="sr-only">Tempo rimanente: </span>
                {formatClock(remaining)}
              </span>
            )}
            {status}
            <span className="inline-flex items-center gap-1.5">
              <span className="font-display text-[13px] font-bold tracking-normal text-vv-lilac">{m.duel?.outcome === "lost" ? "—" : `+${m.points} PT`}</span>
              <DifficultyDots level={m.difficulty} size={5} />
            </span>
          </span>
        </span>
        <IconChevron size={16} className="shrink-0 text-vv-text2" />
      </Link>
    </li>
  );
}

/** Missioni tab: header, filter chips (links with ?f=) and the cards of the selected filter. */
export function MissionListVV({
  missions,
  filter,
  phase,
  serverNow,
  teamName,
}: {
  missions: MissionCard[];
  filter: MissionFilter;
  phase: Phase;
  serverNow: string;
  teamName: string | null;
}) {
  const nowMs = useServerNow(serverNow);
  // Same rule as the detail page: once the evening is over nothing is active any more.
  const closed = phase === "finished";
  const counts = filterCounts(missions, nowMs, closed);
  const list = filterMissions(missions, filter, nowMs, closed);

  return (
    <div className="flex flex-col">
      <h1 className="font-display text-xl font-bold tracking-[1px] text-vv-text">LE TUE MISSIONI</h1>
      <p className="text-xs text-vv-text2">Tutte le tue operazioni.</p>
      {phase === "finished" && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-vv-violet/35 bg-vv-card2 p-3 text-center font-vv-mono text-sm tracking-[1px] text-vv-lilac"
        >
          La serata è chiusa
        </p>
      )}
      <nav aria-label="Filtro missioni" className="my-3 flex gap-1.5">
        {CHIPS.map(({ f, label }) => {
          const on = f === filter;
          return (
            <Link
              key={f}
              href={`/missioni?f=${f}`}
              replace
              scroll={false}
              aria-current={on ? "page" : undefined}
              className={`flex-1 rounded-[10px] border py-[7px] text-center font-vv-mono text-[10px] tracking-[1px] ${
                on ? "border-vv-violet bg-vv-violet/15 text-vv-text" : "border-vv-violet/25 text-vv-text2"
              }`}
            >
              {label} {counts[f]}
            </Link>
          );
        })}
      </nav>
      {list.length === 0 ? (
        <p className="py-6 text-center text-vv-text2">Nessuna missione qui.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((m) => (
            <CardRow key={m.assignmentId} m={m} filter={filter} nowMs={nowMs} teamName={teamName} />
          ))}
        </ul>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { IconClock } from "@/components/vv/icons";
import { DifficultyDots } from "@/components/vv/DifficultyDots";
import { useServerNow } from "@/lib/client/use-server-now";
import { activeMissions, formatClock, kindLabel, moreActive, timerStage, type TimerStage } from "@/lib/missions/active";
import type { MissionCard } from "@/lib/missions/load";

/** The card border follows the mini timer: violet, then warn in the last minute, ko in the last 30 s. */
const BORDER: Record<TimerStage, string> = {
  normal: "border-vv-violet shadow-[0_0_20px_rgb(168_85_247/0.25)]",
  warn: "border-vv-warn",
  danger: "border-vv-ko",
  final: "border-vv-ko",
  expired: "border-vv-ko",
};

const CLOCK_COLOR: Record<TimerStage, string> = {
  normal: "text-vv-text2",
  warn: "text-vv-warn",
  danger: "text-vv-ko",
  final: "text-vv-ko",
  expired: "text-vv-ko",
};

/** Home, missions phase: the most urgent active mission, or "NESSUN SEGNALE ATTIVO". */
export function ActiveMissionCard({
  missions,
  serverNow,
  teamName,
}: {
  missions: MissionCard[];
  serverNow: string;
  teamName: string | null;
}) {
  const nowMs = useServerNow(serverNow);
  const active = activeMissions(missions, nowMs);
  const m = active[0];

  if (!m) {
    return (
      <section className="vv-card px-4 py-[26px] text-center">
        <p className="vv-label">MISSIONI</p>
        <h2 className="mb-1.5 mt-2 font-display text-xl font-bold tracking-wide text-vv-text">
          NESSUN SEGNALE ATTIVO
        </h2>
        <p className="text-sm text-vv-text2">Sarai avvisato quando verrà attivata una missione.</p>
      </section>
    );
  }

  const remaining = m.expiresAt ? Date.parse(m.expiresAt) - nowMs : null;
  const stage = remaining === null ? "normal" : timerStage(remaining);
  const more = active.length - 1;

  return (
    <section className={`vv-card ${BORDER[stage]} transition-colors`} data-testid="active-mission">
      <p className="vv-label text-vv-violet">{kindLabel(m.kind, teamName)}</p>
      <h2 className="mb-1 mt-1.5 font-display text-[19px] font-bold leading-snug tracking-wide text-vv-text">
        {m.title}
      </h2>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px]">
        <span className="inline-flex items-center gap-2">
          <span className="font-display font-bold text-vv-lilac">+{m.points} PT</span>
          <DifficultyDots level={m.difficulty} />
        </span>
        {remaining !== null && (
          <span className={`inline-flex items-center gap-1.5 font-vv-mono tabular-nums ${CLOCK_COLOR[stage]}`}>
            <IconClock size={15} />
            <span className="sr-only">Tempo rimanente: </span>
            {formatClock(remaining)}
          </span>
        )}
      </div>
      {more > 0 && <p className="mt-1.5 text-[13px] text-vv-text2">{moreActive(more)}</p>}
      <Link href={`/missioni/${m.assignmentId}`} className="vv-btn mt-4 w-full">
        APRI MISSIONE
      </Link>
    </section>
  );
}

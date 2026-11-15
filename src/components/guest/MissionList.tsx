import type { ReactNode } from "react";
import { IconCheck, IconClock } from "@/components/vv/icons";
import type { MissionCard, MissionData } from "@/lib/missions/load";
import { STATUS_LABELS } from "@/lib/missions/status";
import { isMissed, isNewMission, sortByUrgency } from "@/lib/missions/timing";
import type { Phase } from "@/lib/types";
import { Countdown } from "./Countdown";
import { ScrollToHash } from "./ScrollToHash";
import { SubmitProof } from "./SubmitProof";

type Look = "active" | "review" | "done" | "expired" | "rejected" | "idle";

/** Card border/glow per state: active violet, in review warn, completed ok, expired soft ko, rejected ko. */
const CARD_LOOK: Record<Look, string> = {
  active: "border-vv-violet shadow-[0_0_20px_rgb(168_85_247/0.3)]",
  review: "border-vv-warn/70",
  done: "border-vv-ok/70",
  expired: "border-vv-ko/30 opacity-70",
  rejected: "border-vv-ko",
  idle: "border-vv-violet/35",
};

const STATUS_COLOR: Record<Look, string> = {
  active: "text-vv-lilac",
  review: "text-vv-warn",
  done: "text-vv-ok",
  expired: "text-vv-ko/80",
  rejected: "text-vv-ko",
  idle: "text-vv-text2",
};

function Card({ m, phase, serverNow }: { m: MissionCard; phase: Phase; serverNow: string }) {
  const nowMs = Date.parse(serverNow);
  const missed = isMissed(m, nowMs);
  const open = m.status === "todo" || m.status === "rejected";
  const canSubmit = phase === "missions" && open && !missed && m.active;
  const fresh = isNewMission(m, nowMs) && !missed && m.active;

  const inactive = !m.active && open;
  const look: Look = inactive || missed
    ? "expired"
    : m.status === "pending"
      ? "review"
      : m.status === "approved"
        ? "done"
        : m.status === "rejected"
          ? "rejected"
          : canSubmit
            ? "active"
            : "idle";
  // The check icon replaces the "✓" glyph of the approved label.
  const label = inactive
    ? "Missione disattivata"
    : missed
      ? "Scaduta"
      : STATUS_LABELS[m.status].replace(/\s*✓$/, "");
  const icon: ReactNode =
    look === "review" ? <IconClock size={16} /> : look === "done" ? <IconCheck size={16} /> : null;

  return (
    <li
      id={`m-${m.assignmentId}`}
      className={`scroll-mt-6 rounded-2xl border bg-vv-card p-4 text-vv-text ${CARD_LOOK[look]}`}
      data-missed={missed || undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-display text-lg font-bold leading-snug tracking-wide">
          {m.title}
          {fresh && (
            <span className="ml-2 inline-block rounded-full border border-vv-fuchsia px-2 py-0.5 align-middle font-vv-mono text-[11px] font-medium tracking-[1px] text-vv-fuchsia">
              Nuova!
            </span>
          )}
        </h3>
        <span className="shrink-0 font-display font-bold text-vv-lilac">{m.points} PT</span>
      </div>
      {m.description && <p className="mt-1.5 text-sm text-vv-text2">{m.description}</p>}
      <p
        className={`mt-3 flex items-center gap-1.5 font-vv-mono text-xs uppercase tracking-[1.5px] ${STATUS_COLOR[look]}`}
        data-status={inactive ? "inactive" : missed ? "missed" : m.status}
      >
        {icon}
        {label}
      </p>
      {m.active && m.expiresAt && open && !missed && phase === "missions" && (
        <p className="mt-2 text-sm">
          <Countdown expiresAt={m.expiresAt} serverNow={serverNow} />
        </p>
      )}
      {canSubmit && <SubmitProof assignmentId={m.assignmentId} requiresPhoto={m.requiresPhoto} />}
    </li>
  );
}

function Section({
  title,
  note,
  cards,
  phase,
  serverNow,
}: {
  title: string;
  note?: string;
  cards: MissionCard[];
  phase: Phase;
  serverNow: string;
}) {
  if (cards.length === 0) return null;
  const sorted = sortByUrgency(cards, Date.parse(serverNow));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="vv-label">{title}</h2>
      {note && <p className="text-sm text-vv-text2">{note}</p>}
      <ul className="flex flex-col gap-3">
        {sorted.map((m) => (
          <Card key={m.assignmentId} m={m} phase={phase} serverNow={serverNow} />
        ))}
      </ul>
    </section>
  );
}

export function MissionList({
  data,
  phase,
  serverNow,
}: {
  data: MissionData;
  phase: Phase;
  serverNow: string;
}) {
  const empty = data.individual.length + data.specific.length + data.group.length === 0;
  return (
    <div className="flex flex-col gap-6">
      {phase === "finished" && (
        <p
          role="status"
          className="rounded-xl border border-vv-violet/35 bg-vv-card2 p-3 text-center font-vv-mono text-sm tracking-[1px] text-vv-lilac"
        >
          La serata è chiusa
        </p>
      )}
      {empty && <p className="text-vv-text2">Nessuna missione per ora.</p>}
      <Section title="Le tue missioni" cards={data.individual} phase={phase} serverNow={serverNow} />
      <Section title="Missioni speciali per te" cards={data.specific} phase={phase} serverNow={serverNow} />
      <Section
        title="Missioni della tua squadra"
        note={data.teammates.length ? `La tua squadra: ${data.teammates.join(", ")}` : undefined}
        cards={data.group}
        phase={phase}
        serverNow={serverNow}
      />
      <ScrollToHash />
    </div>
  );
}

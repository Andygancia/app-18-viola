"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { IconCheck, IconClock } from "@/components/vv/icons";
import { VoteStartButton } from "@/components/vv/VoteStartButton";
import { ProofAction } from "@/components/vv/ProofAction";
import { DifficultyDots } from "@/components/vv/DifficultyDots";
import { useServerNow } from "@/lib/client/use-server-now";
import { formatClock, kindLabel, timerStage, type TimerStage } from "@/lib/missions/active";
import {
  formatReleaseTime,
  missionOutcome,
  missionView,
  OUTCOME_TEXT,
  pendingLabel,
  type MissionOutcome,
} from "@/lib/missions/detail";
import { missionNumber } from "@/lib/missions/filters";
import type { MissionCard } from "@/lib/missions/load";

const CLOCK_COLOR: Record<TimerStage, string> = {
  normal: "text-vv-text",
  warn: "text-vv-warn",
  danger: "text-vv-ko",
  final: "text-vv-ko",
  expired: "text-vv-ko",
};

const OUTCOME: Record<MissionOutcome, ReactNode> = {
  completata: (
    <span className="inline-flex items-center gap-1 text-vv-ok">
      <IconCheck size={14} />
      {OUTCOME_TEXT.completata}
    </span>
  ),
  scaduta: <span className="text-vv-ko/80">{OUTCOME_TEXT.scaduta}</span>,
  rifiutata: <span className="text-vv-ko/80">{OUTCOME_TEXT.rifiutata}</span>,
  "non-disponibile": <span className="text-vv-text2">{OUTCOME_TEXT["non-disponibile"]}</span>,
  "duello-vinto": <span className="text-vv-ok">{OUTCOME_TEXT["duello-vinto"]}</span>,
  "duello-perso": <span className="text-vv-ko/80">{OUTCOME_TEXT["duello-perso"]}</span>,
  "non-superata": <span className="text-vv-ko/80">{OUTCOME_TEXT["non-superata"]}</span>,
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-vv-text2">{label}</dt>
      <dd className="text-right text-vv-text">{children}</dd>
    </div>
  );
}

function TeamBox({ teamName, teammates }: { teamName: string | null; teammates: string[] }) {
  return (
    <div className="mt-4 rounded-xl bg-vv-card2 p-3 text-[13px]" data-testid="mission-team">
      <p className="vv-label text-vv-fuchsia">{teamName ?? "SQUADRA"}</p>
      <p className="mt-1 text-vv-text2">
        {teammates.length > 0 ? <>Con: <span className="text-vv-text">{teammates.join(", ")}</span></> : "Solo tu, per ora"}
      </p>
    </div>
  );
}

/** /missioni/[id]: the active mission with its countdown and proof action, the shared review state or the archive card. */
export function MissionDetail({
  card,
  teamName,
  teammates,
  serverNow,
  photoUrl,
  closed,
}: {
  card: MissionCard;
  teamName: string | null;
  teammates: string[];
  serverNow: string;
  photoUrl: string | null;
  /** The evening is over: nothing can be sent any more. */
  closed: boolean;
}) {
  const nowMs = useServerNow(serverNow);
  // While the proof flow owns the screen (preview, sending, success) the active layout stays,
  // so the refresh after a send or the timer running out cannot unmount it halfway.
  const [proofOpen, setProofOpen] = useState(false);
  const view = proofOpen ? "active" : missionView(card, nowMs, closed);
  const group = card.kind === "group";
  const header = `${kindLabel(card.kind, teamName)} ${missionNumber(card.assignmentId)}`;
  const kindColor = group ? "text-vv-fuchsia" : "text-vv-violet";

  const back = (
    <Link href="/missioni" className="mb-3 self-start text-[13px] text-vv-lilac">
      ‹ Indietro
    </Link>
  );

  const versus = card.duel?.opponent ? (
    <p className={`font-vv-mono text-[10px] uppercase tracking-[1.5px] ${kindColor}`}>CONTRO {card.duel.opponent}</p>
  ) : null;

  const description = card.description && (
    <p className="text-sm leading-relaxed text-vv-text2">{card.description}</p>
  );

  if (view === "archive") {
    return (
      <article className="flex flex-col" data-testid="mission-detail" data-view="archive">
        {back}
        <p className={`font-vv-mono text-[10px] uppercase tracking-[1.5px] ${kindColor}`}>{header} · ARCHIVIO</p>
        {versus}
        <h1 className="mb-1.5 mt-2 font-display text-2xl font-bold uppercase tracking-[1px] text-vv-text">
          {card.title}
        </h1>
        {description}
        <dl className="mt-3 flex flex-col gap-1.5 rounded-xl bg-vv-card2 p-3 text-[13px]">
          <Row label="Attivata">{formatReleaseTime(card.releasedAt)}</Row>
          <Row label="Durata">{card.durationMinutes ? `${card.durationMinutes} min` : "—"}</Row>
          <Row label="Esito">{OUTCOME[missionOutcome(card, nowMs)]}</Row>
          <Row label="Punti">
            {card.duel?.outcome === "lost" ? (
              <span className="text-vv-text2">—</span>
            ) : (
              <span className="font-display font-bold text-vv-lilac">+{card.pointsAwarded} PT</span>
            )}
          </Row>
        </dl>
        {group && <TeamBox teamName={teamName} teammates={teammates} />}
        {photoUrl && (
          <>
            <p className="vv-label mt-4 text-vv-text2">LA TUA FOTO</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed Storage URL */}
            <img
              src={photoUrl}
              alt="La foto che hai inviato"
              className="mt-2 max-h-80 w-full rounded-[14px] border border-vv-violet/35 object-cover"
            />
          </>
        )}
      </article>
    );
  }

  const remaining = card.expiresAt ? Date.parse(card.expiresAt) - nowMs : null;
  const showClock = view === "active" && remaining !== null;

  return (
    <article className="flex flex-col" data-testid="mission-detail" data-view={view}>
      {back}
      <p className={`text-center font-vv-mono text-[10px] uppercase tracking-[1.5px] ${kindColor}`}>{header}</p>
      {versus && <div className="text-center">{versus}</div>}
      {showClock && (
        <div className="mt-2 text-center">
          <p
            className={`font-display text-[54px] font-bold leading-none tabular-nums ${CLOCK_COLOR[timerStage(remaining)]}`}
            role="timer"
          >
            {formatClock(remaining)}
          </p>
          <p className="mt-1 font-vv-mono text-[10px] tracking-[1.5px] text-vv-text2">TEMPO RIMANENTE</p>
        </div>
      )}
      <h1 className="mb-1.5 mt-3.5 font-display text-2xl font-bold uppercase tracking-[1px] text-vv-text">
        {card.title}
      </h1>
      {description}
      <p className="mb-1 mt-3.5 flex items-center gap-2 font-vv-mono text-xs tracking-[1.5px] text-vv-lilac">
        RICOMPENSA: +{card.points} PT
        <DifficultyDots level={card.difficulty} />
      </p>
      <p className="text-xs text-vv-text2">
        {card.requiresText
          ? "Prova richiesta: un testo"
          : card.requiresPhoto
            ? "Prova richiesta: una foto"
            : "Prova richiesta: conferma di averla completata"}
      </p>
      {group && <TeamBox teamName={teamName} teammates={teammates} />}
      {view === "pending" ? (
        <p
          role="status"
          className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-vv-warn/60 bg-vv-card2 p-3 font-vv-mono text-xs tracking-[1px] text-vv-warn"
        >
          <IconClock size={15} />
          {pendingLabel(card)}
        </p>
      ) : (
        <div className="mt-6">
          {card.vote ? (
            <VoteStartButton assignmentId={card.assignmentId} />
          ) : (
            <ProofAction
              assignmentId={card.assignmentId}
              requiresPhoto={card.requiresPhoto}
              requiresText={card.requiresText}
              title={card.title}
              expiresAt={card.expiresAt}
              serverNow={serverNow}
              points={card.points}
              onFlowChange={setProofOpen}
            />
          )}
        </div>
      )}
    </article>
  );
}

import type { MissionCard, MissionData } from "@/lib/missions/load";
import { STATUS_LABELS } from "@/lib/missions/status";
import { isMissed, isNewMission, sortByUrgency } from "@/lib/missions/timing";
import type { Phase } from "@/lib/types";
import { Countdown } from "./Countdown";
import { SubmitProof } from "./SubmitProof";

function Card({ m, phase, serverNow }: { m: MissionCard; phase: Phase; serverNow: string }) {
  const nowMs = Date.parse(serverNow);
  const missed = isMissed(m, nowMs);
  const open = m.status === "todo" || m.status === "rejected";
  const canSubmit = phase === "missions" && open && !missed && m.active;
  const fresh = isNewMission(m, nowMs) && !missed && m.active;
  return (
    <li
      className={`rounded-2xl border p-4 ${missed || !m.active ? "border-zinc-200 bg-zinc-100 text-zinc-500" : "border-zinc-200 bg-white text-zinc-900"}`}
      data-missed={missed || undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">
          {m.title}
          {fresh && (
            <span className="ml-2 rounded-full bg-amber-200 px-2 py-0.5 align-middle text-xs font-semibold text-amber-900">
              Nuova!
            </span>
          )}
        </h3>
        <span className="shrink-0 text-sm text-zinc-600">{m.points} pt</span>
      </div>
      {m.description && <p className="mt-1 text-sm text-zinc-700">{m.description}</p>}
      <p className="mt-2 text-sm font-medium" data-status={!m.active && open ? "inactive" : missed ? "missed" : m.status}>
        {!m.active && open ? "Missione disattivata" : missed ? "Scaduta" : STATUS_LABELS[m.status]}
      </p>
      {m.active && m.expiresAt && open && !missed && phase === "missions" && (
        <p className="mt-1 text-sm">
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
      <h2 className="text-lg font-semibold">{title}</h2>
      {note && <p className="text-sm text-zinc-600">{note}</p>}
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
        <p role="status" className="rounded-xl bg-zinc-100 p-3 text-center font-medium text-zinc-900">
          La serata è chiusa
        </p>
      )}
      {empty && <p className="text-zinc-600">Nessuna missione per ora.</p>}
      <Section title="Le tue missioni" cards={data.individual} phase={phase} serverNow={serverNow} />
      <Section title="Missioni speciali per te" cards={data.specific} phase={phase} serverNow={serverNow} />
      <Section
        title="Missioni della tua squadra"
        note={data.teammates.length ? `La tua squadra: ${data.teammates.join(", ")}` : undefined}
        cards={data.group}
        phase={phase}
        serverNow={serverNow}
      />
    </div>
  );
}

import type { MissionCard, MissionData } from "@/lib/missions/load";
import { STATUS_LABELS } from "@/lib/missions/status";
import type { Phase } from "@/lib/types";
import { SubmitProof } from "./SubmitProof";

function Card({ m, phase }: { m: MissionCard; phase: Phase }) {
  const canSubmit = phase === "missions" && (m.status === "todo" || m.status === "rejected");
  return (
    <li className="rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">{m.title}</h3>
        <span className="shrink-0 text-sm text-zinc-600">{m.points} pt</span>
      </div>
      {m.description && <p className="mt-1 text-sm text-zinc-700">{m.description}</p>}
      <p className="mt-2 text-sm font-medium" data-status={m.status}>
        {STATUS_LABELS[m.status]}
      </p>
      {canSubmit && <SubmitProof assignmentId={m.assignmentId} requiresPhoto={m.requiresPhoto} />}
    </li>
  );
}

function Section({
  title,
  note,
  cards,
  phase,
}: {
  title: string;
  note?: string;
  cards: MissionCard[];
  phase: Phase;
}) {
  if (cards.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {note && <p className="text-sm text-zinc-600">{note}</p>}
      <ul className="flex flex-col gap-3">
        {cards.map((m) => (
          <Card key={m.assignmentId} m={m} phase={phase} />
        ))}
      </ul>
    </section>
  );
}

export function MissionList({ data, phase }: { data: MissionData; phase: Phase }) {
  const empty = data.individual.length + data.specific.length + data.group.length === 0;
  return (
    <div className="flex flex-col gap-6">
      {phase === "finished" && (
        <p role="status" className="rounded-xl bg-zinc-100 p-3 text-center font-medium text-zinc-900">
          La serata è chiusa
        </p>
      )}
      {empty && <p className="text-zinc-600">Nessuna missione per ora.</p>}
      <Section title="Le tue missioni" cards={data.individual} phase={phase} />
      <Section title="Missioni speciali per te" cards={data.specific} phase={phase} />
      <Section
        title="Missioni della tua squadra"
        note={
          data.teammates.length ? `La tua squadra: ${data.teammates.join(", ")}` : undefined
        }
        cards={data.group}
        phase={phase}
      />
    </div>
  );
}

"use client";

import { useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { setMissionAudience } from "@/app/host/actions";
import { audienceLabel, type Audience } from "@/lib/missions/audience";

export type AudienceMission = {
  id: number;
  title: string;
  kind: "individual" | "group" | "duel";
  recipients: string | null;
  audience: Audience;
  userIds: string[];
};

const OPTIONS: { value: Audience; label: string }[] = [
  { value: "all", label: "Tutti" },
  { value: "except", label: "Tutti tranne…" },
  { value: "only", label: "Solo…" },
];

export function AudienceCard({
  mission,
  guests,
}: {
  mission: AudienceMission;
  guests: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [audience, setAudience] = useState<Audience>(mission.audience);
  const [selected, setSelected] = useState<Set<string>>(new Set(mission.userIds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savedNames = guests.filter((g) => mission.userIds.includes(g.id)).map((g) => g.name);
  const label = audienceLabel(mission.audience, savedNames);
  const warning = mission.audience === "only" && savedNames.length === 0;

  /** Ticks never carry over between "except" and "only": that would invert their meaning. */
  function changeAudience(next: Audience) {
    if (next === "except" || next === "only") {
      setSelected(new Set(next === mission.audience ? mission.userIds : []));
    }
    setAudience(next);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await setMissionAudience({
        missionId: mission.id,
        audience,
        userIds: audience === "all" ? [] : [...selected],
      });
      if (!res.ok) setError("Salvataggio non riuscito: la missione non esiste più o i dati non sono validi.");
    } catch (e) {
      unstable_rethrow(e);
      setError("Salvataggio non riuscito. Controlla la connessione e riprova.");
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900">
      <h2 className="font-semibold">{mission.title}</h2>
      <p className="text-xs text-zinc-600">
        {mission.kind === "individual" ? "Individuale" : mission.kind === "duel" ? "Duello" : "Di gruppo"}
        {mission.recipients ? ` · ${mission.recipients}` : ""}
      </p>
      {label && <p className={`text-sm ${warning ? "text-red-600" : "text-zinc-700"}`}>{label}</p>}
      <fieldset className="flex flex-wrap gap-3 text-sm">
        <legend className="sr-only">Chi riceve: {mission.title}</legend>
        {OPTIONS.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={`audience-${mission.id}`}
              checked={audience === o.value}
              onChange={() => changeAudience(o.value)}
            />
            {o.label}
          </label>
        ))}
      </fieldset>
      {audience !== "all" && (
        <div role="group" aria-label="Ospiti" className="grid gap-1 sm:grid-cols-2">
          {guests.length === 0 && <p className="text-sm text-zinc-600">Nessun invitato ancora.</p>}
          {guests.map((g) => (
            <label key={g.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.has(g.id)} onChange={() => toggle(g.id)} />
              {g.name}
            </label>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="min-h-11 rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? "Salvo..." : "Salva"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}

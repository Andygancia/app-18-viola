"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { upsertMission } from "@/app/host/actions";

type Kind = "individual" | "specific" | "group" | "duel";
type Mission = {
  id?: number;
  kind: Kind;
  title: string;
  description: string;
  points: number;
  requires_photo: boolean;
  target_user_id: string | null;
  active: boolean;
  duration_minutes?: number | null;
  deadline_at?: string | null;
  recipients?: "normal" | "all" | "random";
  random_count?: number | null;
};

export function MissionForm({
  mission,
  guests,
}: {
  mission: Mission;
  guests: { id: string; display_name: string }[];
}) {
  const deadlineRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const isNew = mission.id === undefined;
  const [recipients, setRecipients] = useState(mission.recipients ?? "normal");

  // The stored instant is shown in the phone's own time zone.
  useEffect(() => {
    const el = deadlineRef.current;
    if (!el || !mission.deadline_at) return;
    const d = new Date(mission.deadline_at);
    const pad = (n: number) => String(n).padStart(2, "0");
    el.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }, [mission.deadline_at]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const input = {
      id: mission.id,
      kind: mission.kind,
      title: String(fd.get("title") ?? ""),
      description: String(fd.get("description") ?? ""),
      points: Number(fd.get("points") ?? 0),
      requiresPhoto: fd.get("requiresPhoto") === "on",
      targetUserId: mission.kind === "specific" ? String(fd.get("target") ?? "") : undefined,
      active: fd.get("active") === "on",
      durationMinutes: fd.get("duration") ? Number(fd.get("duration")) : null,
      deadlineAt: fd.get("deadline") ? new Date(String(fd.get("deadline"))).toISOString() : null,
      recipients: mission.kind === "specific" ? ("normal" as const) : recipients,
      randomCount:
        mission.kind !== "specific" && recipients === "random" ? Number(fd.get("randomCount") ?? 0) : null,
    };
    start(async () => {
      try {
        await upsertMission(input);
        setError(null);
        setSaved(true);
        if (isNew) {
          form.reset();
          setRecipients("normal");
        }
      } catch {
        setSaved(false);
        setError("Salvataggio non riuscito: controlla i campi");
      }
    });
  }

  const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3"
    >
      <h2 className="font-semibold text-zinc-900">
        {isNew ? "Nuova missione" : mission.title || "Missione"}
        {!isNew && !mission.active && <span className="ml-2 text-sm font-normal text-zinc-600">(disattivata)</span>}
      </h2>
      <input name="title" defaultValue={mission.title} placeholder="Titolo" required maxLength={120} className={field} />
      <textarea
        name="description"
        defaultValue={mission.description}
        placeholder="Descrizione"
        rows={3}
        maxLength={1000}
        className={field}
      />
      {mission.kind === "specific" && (
        <select name="target" defaultValue={mission.target_user_id ?? ""} required className={field}>
          <option value="" disabled>
            Scegli l&apos;invitato
          </option>
          {guests.map((g) => (
            <option key={g.id} value={g.id}>
              {g.display_name}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap items-center gap-4 text-zinc-900">
        <label className="flex items-center gap-2">
          Punti
          <input
            name="points"
            type="number"
            min={1}
            max={1000}
            defaultValue={mission.points}
            required
            className="w-24 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base"
          />
        </label>
        <label className="flex items-center gap-2">
          <input name="requiresPhoto" type="checkbox" defaultChecked={mission.requires_photo} className="size-5" />
          Serve la foto
        </label>
        <label className="flex items-center gap-2">
          <input name="active" type="checkbox" defaultChecked={mission.active} className="size-5" />
          Attiva
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-zinc-900">
        <label className="flex items-center gap-2">
          Durata (minuti)
          <input
            name="duration"
            type="number"
            min={1}
            max={1440}
            defaultValue={mission.duration_minutes ?? ""}
            className="w-24 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base"
          />
        </label>
        <label className="flex items-center gap-2">
          Scadenza fissa
          <input
            ref={deadlineRef}
            name="deadline"
            type="datetime-local"
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base"
          />
        </label>
        {mission.kind !== "specific" && (
          <>
            <label className="flex items-center gap-2">
              Destinatari
              <select
                name="recipients"
                value={recipients}
                onChange={(e) => setRecipients(e.target.value as "normal" | "all" | "random")}
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base"
              >
                <option value="normal">{mission.kind === "duel" ? "Una coppia" : "Normale"}</option>
                <option value="all">{mission.kind === "duel" ? "Tutti, a coppie" : "Tutti"}</option>
                <option value="random">{mission.kind === "duel" ? "N coppie a caso" : "N persone a caso"}</option>
              </select>
            </label>
            {recipients === "random" && (
              <input
                name="randomCount"
                type="number"
                min={1}
                max={1000}
                required
                aria-label={mission.kind === "duel" ? "Quante coppie" : "Quante persone"}
                defaultValue={mission.random_count ?? 1}
                className="w-24 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base"
              />
            )}
          </>
        )}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {pending ? "Salvo..." : "Salva"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {saved && !error && <p role="status" className="text-sm text-green-800">Salvato</p>}
    </form>
  );
}

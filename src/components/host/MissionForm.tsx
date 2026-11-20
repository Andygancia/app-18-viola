"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { upsertMission } from "@/app/host/actions";
import { AudiencePicker } from "@/components/host/AudiencePicker";
import { CommandField } from "@/components/host/CommandField";
import { hasVoteCommand } from "@/lib/missions/commands";
import { audienceLabel, nextAudienceSelection, type Audience } from "@/lib/missions/audience";

type Kind = "individual" | "specific" | "group" | "duel";
export type Mission = {
  id?: number;
  kind: Kind;
  title: string;
  description: string;
  points: number;
  difficulty: number;
  requires_photo: boolean;
  requires_text: boolean;
  target_user_id: string | null;
  active: boolean;
  duration_minutes?: number | null;
  deadline_at?: string | null;
  recipients?: "normal" | "all" | "random";
  random_count?: number | null;
  auto_approve?: boolean;
  audience?: Audience;
  audience_user_ids?: string[];
};

export function MissionForm({
  mission,
  guests,
  embedded = false,
  onCreated,
  onCancel,
  extraAction,
}: {
  mission: Mission;
  guests: { id: string; display_name: string }[];
  embedded?: boolean;
  onCreated?: () => void;
  onCancel?: () => void;
  extraAction?: React.ReactNode;
}) {
  const deadlineRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editCount = useRef(0);
  const [pending, start] = useTransition();
  const isNew = mission.id === undefined;
  const [requiresPhoto, setRequiresPhoto] = useState(mission.requires_photo);
  const [requiresText, setRequiresText] = useState(mission.requires_text);
  const [recipients, setRecipients] = useState(mission.recipients ?? "normal");
  const savedAudience: { audience: Audience; userIds: string[] } = {
    audience: mission.audience ?? "all",
    userIds: mission.audience_user_ids ?? [],
  };
  const [audience, setAudience] = useState<Audience>(savedAudience.audience);
  const [selected, setSelected] = useState<Set<string>>(new Set(savedAudience.userIds));
  const [audienceError, setAudienceError] = useState(false);
  const [voteNote, setVoteNote] = useState(hasVoteCommand(mission.title) || hasVoteCommand(mission.description));
  const [savedAsNew, setSavedAsNew] = useState(false);
  const pickerGuests = guests.map((g) => ({ id: g.id, name: g.display_name }));
  const savedNames = pickerGuests.filter((g) => savedAudience.userIds.includes(g.id)).map((g) => g.name);
  const savedLabel = isNew ? null : audienceLabel(savedAudience.audience, savedNames);
  const warning = !isNew && savedAudience.audience === "only" && savedNames.length === 0;

  function changeAudience(next: Audience) {
    setSelected(new Set(nextAudienceSelection(next, savedAudience, [...selected])));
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
      difficulty: Number(fd.get("difficulty") ?? 1),
      requiresPhoto: fd.get("requiresPhoto") === "on",
      requiresText: fd.get("requiresText") === "on",
      targetUserId: mission.kind === "specific" ? String(fd.get("target") ?? "") : undefined,
      active: fd.get("active") === "on",
      autoApprove: mission.kind === "duel" ? false : fd.get("autoApprove") === "on",
      audience:
        mission.kind === "specific"
          ? undefined
          : { audience, userIds: audience === "all" ? [] : [...selected] },
      durationMinutes: fd.get("duration") ? Number(fd.get("duration")) : null,
      deadlineAt: fd.get("deadline") ? new Date(String(fd.get("deadline"))).toISOString() : null,
      recipients: mission.kind === "specific" ? ("normal" as const) : recipients,
      randomCount:
        mission.kind !== "specific" && recipients === "random" ? Number(fd.get("randomCount") ?? 0) : null,
    };
    const editsAtSubmit = editCount.current;
    start(async () => {
      try {
        const res = await upsertMission(input);
        setError(null);
        setAudienceError(res.audienceError === true);
        setSavedAsNew(isNew);
        setSaved(res.audienceError !== true);
        if (res.audienceError !== true && editCount.current === editsAtSubmit) setDirty(false);
        if (isNew && res.audienceError !== true) onCreated?.();
        if (isNew) {
          form.reset();
          setRequiresPhoto(mission.requires_photo);
          setRequiresText(mission.requires_text);
          setRecipients("normal");
          setAudience("all");
          setSelected(new Set());
        }
      } catch {
        setSaved(false);
        setAudienceError(false);
        setError("Salvataggio non riuscito: controlla i campi");
      }
    });
  }

  const field = "hv-input";

  return (
    <form
      onSubmit={onSubmit}
      onChange={(e) => {
        editCount.current += 1;
        setDirty(true);
        if (saved) setSaved(false);
        if (audienceError) setAudienceError(false);
        const f = new FormData(e.currentTarget);
        setVoteNote(hasVoteCommand(String(f.get("title") ?? "")) || hasVoteCommand(String(f.get("description") ?? "")));
      }}
      className={
        embedded ? "flex flex-col gap-2" : "hv-card flex flex-col gap-2"
      }
    >
      {!embedded && (
        <h2 className="hv-section-title">
          {isNew ? "Nuova missione" : mission.title || "Missione"}
          {!isNew && !mission.active && <span className="ml-2 text-sm font-normal text-vv-text2">(disattivata)</span>}
        </h2>
      )}
      <CommandField
        as="input"
        name="title"
        defaultValue={mission.title}
        placeholder="Titolo"
        required
        maxLength={120}
        className={field}
      />
      <CommandField
        as="textarea"
        name="description"
        defaultValue={mission.description}
        placeholder="Descrizione"
        rows={3}
        maxLength={1000}
        className={field}
      />
      <p className="text-xs text-vv-text2">
        Scrivi / nel nome o nella descrizione per vedere i comandi, come /persona-random e /squadra-random.
      </p>
      {voteNote && (
        <p className="hv-note-info">
          Con /votazione decidono gli invitati votando: prova foto/testo e approvazione automatica non si applicano.
        </p>
      )}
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
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          Punti
          <input
            name="points"
            type="number"
            min={1}
            max={1000}
            defaultValue={mission.points}
            required
            className="hv-input w-24"
          />
        </label>
        <fieldset className="hv-diff">
          <legend>Difficoltà</legend>
          {[1, 2, 3].map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="difficulty"
                value={n}
                defaultChecked={mission.difficulty === n}
                aria-label={`Difficoltà ${n} su 3`}
              />
              <span className="hv-diff-dot" aria-hidden="true" />
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2">
          <input
            name="requiresPhoto"
            type="checkbox"
            checked={requiresPhoto}
            onChange={(e) => {
              setRequiresPhoto(e.target.checked);
              if (e.target.checked) setRequiresText(false);
            }}
            className="hv-check"
          />
          Serve la foto
        </label>
        <label className="flex items-center gap-2">
          <input
            name="requiresText"
            type="checkbox"
            checked={requiresText}
            onChange={(e) => {
              setRequiresText(e.target.checked);
              if (e.target.checked) setRequiresPhoto(false);
            }}
            className="hv-check"
          />
          Serve un testo
        </label>
        <label className="flex items-center gap-2">
          <input name="active" type="checkbox" defaultChecked={mission.active} className="hv-check" />
          Attiva
        </label>
        {mission.kind !== "duel" && (
          <label className="flex items-center gap-2">
            <input name="autoApprove" type="checkbox" defaultChecked={mission.auto_approve ?? false} className="hv-check" />
            Approva automaticamente
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          Durata (minuti)
          <input
            name="duration"
            type="number"
            min={1}
            max={1440}
            defaultValue={mission.duration_minutes ?? ""}
            className="hv-input w-24"
          />
        </label>
        <label className="flex items-center gap-2">
          Scadenza fissa
          <input
            ref={deadlineRef}
            name="deadline"
            type="datetime-local"
            className="hv-input w-auto"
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
                className="hv-input w-auto"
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
                className="hv-input w-24"
              />
            )}
          </>
        )}
      </div>
      {mission.kind !== "specific" && (
        <AudiencePicker
          name={String(mission.id ?? `new-${mission.kind}`)}
          audience={audience}
          selected={selected}
          guests={pickerGuests}
          savedLabel={savedLabel}
          warning={warning}
          onAudienceChange={changeAudience}
          onToggle={toggle}
        />
      )}
      <div className="flex gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="hv-btn-quiet flex-1"
          >
            Annulla
          </button>
        )}
        {(isNew || dirty || pending) && (
          <button
            type="submit"
            disabled={pending}
            className={
              onCancel
                ? "hv-btn flex-1"
                : "hv-btn self-start"
            }
          >
            {pending ? "Salvo..." : "Salva"}
          </button>
        )}
        {extraAction}
      </div>
      {error && <p role="alert" className="text-sm text-vv-ko">{error}</p>}
      {audienceError && (
        <p role="alert" className="text-sm text-vv-ko">
          {savedAsNew
            ? "Missione creata, ma chi la riceve non è stato salvato: sistemalo nella sua riga in tabella."
            : "Missione salvata, ma non sono riuscito a salvare chi la riceve. Riprova."}
        </p>
      )}
      {saved && !error && !audienceError && <p role="status" className="text-sm text-vv-ok">Salvato</p>}
    </form>
  );
}

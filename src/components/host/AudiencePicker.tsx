"use client";

import type { Audience } from "@/lib/missions/audience";

const OPTIONS: { value: Audience; label: string }[] = [
  { value: "all", label: "Tutti" },
  { value: "except", label: "Tutti tranne…" },
  { value: "only", label: "Solo…" },
];

export function AudiencePicker({
  name,
  audience,
  selected,
  guests,
  savedLabel,
  warning,
  onAudienceChange,
  onToggle,
}: {
  name: string;
  audience: Audience;
  selected: Set<string>;
  guests: { id: string; name: string }[];
  savedLabel: string | null;
  warning: boolean;
  onAudienceChange: (a: Audience) => void;
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1 text-zinc-900">
      <legend className="text-sm font-medium">Chi la riceve</legend>
      {savedLabel && <p className={`text-sm ${warning ? "text-red-600" : "text-zinc-700"}`}>{savedLabel}</p>}
      <div className="flex flex-wrap gap-3 text-sm">
        {OPTIONS.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={`audience-${name}`}
              checked={audience === o.value}
              onChange={() => onAudienceChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
      {audience !== "all" && (
        <div role="group" aria-label="Ospiti" className="grid gap-1 sm:grid-cols-2">
          {guests.length === 0 && <p className="text-sm text-zinc-600">Nessun invitato ancora.</p>}
          {guests.map((g) => (
            <label key={g.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.has(g.id)} onChange={() => onToggle(g.id)} />
              {g.name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

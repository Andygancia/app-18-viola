"use client";

import { useState } from "react";
import { Chevron } from "@/components/host/Chevron";
import { DeleteMissionButton } from "@/components/host/DeleteMissionButton";
import { MissionForm, type Mission } from "@/components/host/MissionForm";
import { missionRowSummary } from "@/lib/missions/row-summary";

type Guest = { id: string; display_name: string };

export function MissionsTable({
  missions,
  guests,
  headerAction,
}: {
  missions: (Mission & { id: number })[];
  guests: Guest[];
  headerAction?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  function toggle(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-zinc-900">Missioni create</h2>
        {headerAction}
      </div>
      {missions.length === 0 ? (
        <p className="text-sm text-zinc-600">Nessuna missione.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200">
          {missions.map((mission) => {
            const id = mission.id;
            const open = expanded.has(id);
            const panelId = `panel-mission-${id}`;
            const s = missionRowSummary(mission, guests);
            return (
              <li key={id} className="py-1 text-sm text-zinc-900">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? panelId : undefined}
                  onClick={() => toggle(id)}
                  className={`flex w-full min-w-0 items-center gap-2 py-1 text-left ${s.inactive ? "opacity-60" : ""}`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {s.target ? (
                      <>
                        <span className="font-semibold">{s.target}</span> <span>{s.title}</span>
                      </>
                    ) : (
                      <span className="font-semibold">{s.title}</span>
                    )}
                  </span>
                  {s.inactive && <span className="shrink-0 text-zinc-600">disattivata</span>}
                  <span className="shrink-0 font-semibold">{s.points}</span>
                  <Chevron open={open} />
                </button>
                {open && (
                  <div id={panelId} className="pb-2 pt-1">
                    <MissionForm
                      key={id}
                      embedded
                      mission={mission}
                      guests={guests}
                      extraAction={<DeleteMissionButton id={id} title={mission.title} />}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

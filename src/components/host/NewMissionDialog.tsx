"use client";

import { useEffect, useState } from "react";
import { MissionForm } from "@/components/host/MissionForm";
import { newMissionTitle, type NewMissionKind } from "@/lib/missions/new-title";

export function NewMissionDialog({
  kind,
  guests,
}: {
  kind: NewMissionKind;
  guests: { id: string; display_name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const title = newMissionTitle(kind);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={title}
        onClick={() => setOpen(true)}
        className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-300 bg-white text-base leading-none text-zinc-900"
      >
        +
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 text-left font-normal text-zinc-900">
            <h2 className="mb-3 text-lg font-bold">{title}</h2>
            <MissionForm
              embedded
              mission={{
                kind,
                title: "",
                description: "",
                points: 10,
                requires_photo: true,
                requires_text: false,
                target_user_id: null,
                active: true,
                auto_approve: false,
                audience: "all",
                audience_user_ids: [],
              }}
              guests={guests}
              onCreated={() => setOpen(false)}
              onCancel={() => setOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}

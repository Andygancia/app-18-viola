"use client";

import { useState, useTransition } from "react";
import { updateSettings } from "@/app/host/actions";

type Settings = {
  join_code: string;
  individual_per_player: number;
  group_size: number;
  max_songs_per_guest: number;
  auto_approve: boolean;
  leaderboard_visible: boolean;
};

export function SettingsForm({ settings }: { settings: Settings }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const patch = {
      joinCode: String(fd.get("joinCode") ?? ""),
      individualPerPlayer: Number(fd.get("individualPerPlayer")),
      groupSize: Number(fd.get("groupSize")),
      maxSongsPerGuest: Number(fd.get("maxSongsPerGuest")),
      autoApprove: fd.get("autoApprove") === "on",
      leaderboardVisible: fd.get("leaderboardVisible") === "on",
    };
    start(async () => {
      try {
        await updateSettings(patch);
        setMessage({ ok: true, text: "Impostazioni salvate" });
      } catch {
        setMessage({
          ok: false,
          text: "Valori non validi: codice 4-32 caratteri, missioni >= 1, gruppo >= 2, canzoni >= 1",
        });
      }
    });
  }

  const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";
  const label = "flex flex-col gap-1 text-zinc-900";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <label className={label}>
        Codice di registrazione
        <input name="joinCode" defaultValue={settings.join_code} required className={field} />
      </label>
      <label className={label}>
        Missioni individuali per invitato
        <input name="individualPerPlayer" type="number" min={1} step={1} defaultValue={settings.individual_per_player} className={field} />
      </label>
      <label className={label}>
        Dimensione dei gruppi
        <input name="groupSize" type="number" min={2} step={1} defaultValue={settings.group_size} className={field} />
      </label>
      <label className={label}>
        Canzoni massime per invitato
        <input name="maxSongsPerGuest" type="number" min={1} step={1} defaultValue={settings.max_songs_per_guest} className={field} />
      </label>
      <label className="flex items-center gap-2 text-zinc-900">
        <input name="autoApprove" type="checkbox" defaultChecked={settings.auto_approve} />
        Approva automaticamente le prove
      </label>
      <label className="flex items-center gap-2 text-zinc-900">
        <input name="leaderboardVisible" type="checkbox" defaultChecked={settings.leaderboard_visible} />
        Classifica visibile agli invitati
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
      >
        Salva
      </button>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-green-700" : "text-red-600"}>
          {message.text}
        </p>
      )}
    </form>
  );
}

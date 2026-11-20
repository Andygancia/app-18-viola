"use client";

import { useState, useTransition } from "react";
import { updateSettings } from "@/app/host/actions";

type Settings = {
  individual_per_player: number;
  group_size: number;
  max_songs_per_guest: number;
  leaderboard_visible: boolean;
};

export function SettingsForm({ settings }: { settings: Settings }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const patch = {
      individualPerPlayer: Number(fd.get("individualPerPlayer")),
      groupSize: Number(fd.get("groupSize")),
      maxSongsPerGuest: Number(fd.get("maxSongsPerGuest")),
      leaderboardVisible: fd.get("leaderboardVisible") === "on",
    };
    start(async () => {
      try {
        await updateSettings(patch);
        setMessage({ ok: true, text: "Impostazioni salvate" });
      } catch {
        setMessage({
          ok: false,
          text: "Valori non validi: missioni >= 1, gruppo >= 2, canzoni >= 1",
        });
      }
    });
  }

  const field = "hv-input";
  const label = "hv-label flex flex-col gap-1";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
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
      <label className="hv-label flex items-center gap-2">
        <input name="leaderboardVisible" type="checkbox" defaultChecked={settings.leaderboard_visible} className="hv-check" />
        Classifica visibile agli invitati
      </label>
      <button
        type="submit"
        disabled={pending}
        className="hv-btn self-start"
      >
        Salva
      </button>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-vv-ok" : "text-vv-ko"}>
          {message.text}
        </p>
      )}
    </form>
  );
}

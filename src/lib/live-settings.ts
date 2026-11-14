import type { Phase } from "@/lib/types";

/** The event settings the guest shell shows: the phase and whether the leaderboard is revealed. */
export type LiveSettings = { phase: Phase; leaderboardVisible: boolean };

type SettingsRow = { phase?: Phase | null; leaderboard_visible?: boolean | null };

/** The Classifica tab shows a lock unless the leaderboard is explicitly visible. */
export function isLeaderboardLocked(settings: SettingsRow | null | undefined): boolean {
  return settings?.leaderboard_visible !== true;
}

/**
 * Given an event_settings row from a realtime UPDATE, returns the new live settings when the
 * phase or the leaderboard visibility changed (so the shell must refresh), otherwise null.
 * Fields missing from the row keep their current value.
 */
export function nextLiveSettings(current: LiveSettings, row: SettingsRow): LiveSettings | null {
  const next: LiveSettings = {
    phase: row.phase ?? current.phase,
    leaderboardVisible:
      typeof row.leaderboard_visible === "boolean" ? row.leaderboard_visible : current.leaderboardVisible,
  };
  return next.phase !== current.phase || next.leaderboardVisible !== current.leaderboardVisible ? next : null;
}

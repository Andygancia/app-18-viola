import { guestLabel } from "@/lib/profile/label";

export type PresenceRow = {
  display_name: string;
  nickname: string | null;
  checked_in_at: string | null;
};

/** Splits guests into arrived / still to arrive, as labels in Italian alphabetical order. */
export function splitPresence(rows: PresenceRow[]): { present: string[]; missing: string[] } {
  const present: string[] = [];
  const missing: string[] = [];
  for (const r of rows) {
    (r.checked_in_at ? present : missing).push(guestLabel(r.display_name, r.nickname));
  }
  const byName = (a: string, b: string) => a.localeCompare(b, "it");
  return { present: present.sort(byName), missing: missing.sort(byName) };
}

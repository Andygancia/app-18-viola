import { parseMalusNotice } from "@/lib/malus/notice";
import { createSeenStore } from "@/lib/vv/seen-store";

export type MalusItem = { id: number; points: number; title: string };

const store = createSeenStore("vv18-seen-malus");

/** Malus notification ids this device has already shown. Never throws. */
export const readSeenMalus = (): Set<number> => store.read();

/** Remembers these malus as seen, keeping the latest 200 ids. Never throws. */
export const markSeenMalus = (ids: number[]): void => store.mark(ids);

/** Valid malus notifications not yet shown, oldest first. */
export function unseenMalus(
  notifs: { id: number; kind: string | null; body: string; created_at: string }[],
  seen: Set<number>,
): MalusItem[] {
  return notifs
    .filter((n) => n.kind === "malus" && !seen.has(n.id))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .flatMap((n) => {
      const parsed = parseMalusNotice(n.body);
      return parsed ? [{ id: n.id, ...parsed }] : [];
    });
}

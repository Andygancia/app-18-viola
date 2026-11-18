/** True while a malus pop-up is waiting or showing: lower-priority alarms hold back. */
let pending = false;
const listeners = new Set<() => void>();

export function setMalusPending(v: boolean): void {
  if (pending === v) return;
  pending = v;
  for (const cb of [...listeners]) cb();
}

export function getMalusPending(): boolean {
  return pending;
}

/** Shape fits useSyncExternalStore. */
export function subscribeMalusPending(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

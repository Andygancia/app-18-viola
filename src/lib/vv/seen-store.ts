/** Only the latest ids are kept: a party never has more items than this per guest. */
const DEFAULT_CAP = 200;

/**
 * Remembers numeric ids per device: an in-memory session copy plus localStorage.
 * The session copy keeps things from coming back on every refresh when storage throws.
 */
export function createSeenStore(key: string, cap: number = DEFAULT_CAP): {
  read(): Set<number>;
  mark(ids: number[]): void;
} {
  const memory = new Set<number>();

  function readList(): number[] {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((v): v is number => Number.isInteger(v)) : [];
    } catch {
      // No storage (server, private mode, blocked site data) or a corrupt value.
      return [];
    }
  }

  return {
    /** Ids this device has already shown. Never throws. */
    read() {
      return new Set([...readList(), ...memory]);
    },
    /** Remembers these ids as seen, keeping the latest `cap`. Never throws. */
    mark(ids) {
      const fresh = new Set(ids);
      for (const id of fresh) {
        memory.delete(id);
        memory.add(id);
      }
      // Same cap as storage: the Set keeps insertion order, so the oldest go first.
      for (const id of memory) {
        if (memory.size <= cap) break;
        memory.delete(id);
      }
      const list = [...readList().filter((id) => !fresh.has(id)), ...fresh].slice(-cap);
      try {
        localStorage.setItem(key, JSON.stringify(list));
      } catch {
        // Without storage it may show again on the next load; nothing breaks.
      }
    },
  };
}

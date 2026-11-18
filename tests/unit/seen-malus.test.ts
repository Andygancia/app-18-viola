import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The module keeps an in-memory copy for the session: each test gets a fresh one.
let readSeenMalus: typeof import("@/lib/vv/seen-malus").readSeenMalus;
let markSeenMalus: typeof import("@/lib/vv/seen-malus").markSeenMalus;
let unseenMalus: typeof import("@/lib/vv/seen-malus").unseenMalus;

beforeEach(async () => {
  vi.resetModules();
  ({ readSeenMalus, markSeenMalus, unseenMalus } = await import("@/lib/vv/seen-malus"));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    data,
  };
}

const throwing = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

const T1 = "2026-12-01T20:00:00Z";
const T2 = "2026-12-01T20:05:00Z";
const T3 = "2026-12-01T20:10:00Z";

describe("readSeenMalus / markSeenMalus", () => {
  it("round-trips under vv18-seen-malus", () => {
    const s = memoryStorage();
    vi.stubGlobal("localStorage", s);
    markSeenMalus([5]);
    expect(readSeenMalus().has(5)).toBe(true);
    expect(s.data.get("vv18-seen-malus")).toBe("[5]");
  });

  it("never throws and remembers for the session when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    expect(() => markSeenMalus([5])).not.toThrow();
    expect(readSeenMalus().has(5)).toBe(true);
  });
});

describe("unseenMalus", () => {
  const notifs = [
    { id: 2, kind: "malus", body: "-5 punti · Telefono", created_at: T2 },
    { id: 1, kind: "malus", body: "-3 punti · Ritardo", created_at: T1 },
    { id: 3, kind: "bonus", body: "+5 punti", created_at: T3 },
    { id: 4, kind: "malus", body: "testo strano", created_at: T3 },
  ];

  it("keeps valid malus only, oldest first", () => {
    expect(unseenMalus(notifs, new Set())).toEqual([
      { id: 1, points: 3, title: "Ritardo" },
      { id: 2, points: 5, title: "Telefono" },
    ]);
  });

  it("skips seen ids", () => {
    expect(unseenMalus(notifs, new Set([1]))).toEqual([{ id: 2, points: 5, title: "Telefono" }]);
  });
});

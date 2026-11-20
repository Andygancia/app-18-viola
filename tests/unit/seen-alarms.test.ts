import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MissionCard } from "@/lib/missions/load";

// The module keeps an in-memory copy for the session: each test gets a fresh one.
let readSeen: typeof import("@/lib/vv/seen-alarms").readSeen;
let markSeen: typeof import("@/lib/vv/seen-alarms").markSeen;
let unseenActive: typeof import("@/lib/vv/seen-alarms").unseenActive;

beforeEach(async () => {
  vi.resetModules();
  ({ readSeen, markSeen, unseenActive } = await import("@/lib/vv/seen-alarms"));
});

const KEY = "vv18-seen-alarms";
const now = Date.parse("2026-12-01T20:00:00Z");
const at = (s: number) => new Date(now + s * 1000).toISOString();

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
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

function card(id: number, over: Partial<MissionCard> = {}): MissionCard {
  return {
    assignmentId: id,
    title: `m${id}`,
    description: null,
    points: 10,
    requiresPhoto: false,
    requiresText: false,
    difficulty: 1,
    active: true,
    vote: false,
    kind: "individual",
    status: "todo",
    releasedAt: null,
    expiresAt: null,
    durationMinutes: null,
    myPhotoPath: null,
    pointsAwarded: 0,
    duel: null,
    ...over,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readSeen / markSeen", () => {
  it("is empty when nothing is stored", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(readSeen().size).toBe(0);
  });

  it("round-trips and merges ids under vv18-seen-alarms", () => {
    const s = memoryStorage();
    vi.stubGlobal("localStorage", s);
    markSeen([3, 5]);
    markSeen([5, 8]);
    expect([...readSeen()].sort((a, b) => a - b)).toEqual([3, 5, 8]);
    expect(JSON.parse(s.data.get(KEY)!)).toEqual([3, 5, 8]);
  });

  it("keeps only the latest 200 ids", () => {
    const s = memoryStorage();
    vi.stubGlobal("localStorage", s);
    markSeen(Array.from({ length: 150 }, (_, i) => i + 1));
    markSeen(Array.from({ length: 100 }, (_, i) => i + 151));
    const stored = JSON.parse(s.data.get(KEY)!) as number[];
    expect(stored).toHaveLength(200);
    expect(stored[0]).toBe(51);
    expect(stored.at(-1)).toBe(250);
    expect(readSeen().has(50)).toBe(false);
    expect(readSeen().has(250)).toBe(true);
  });

  it("ignores corrupt or non-numeric stored values", () => {
    vi.stubGlobal("localStorage", memoryStorage({ [KEY]: "{not json" }));
    expect(readSeen().size).toBe(0);
    vi.stubGlobal("localStorage", memoryStorage({ [KEY]: JSON.stringify([1, "x", null, 2]) }));
    expect([...readSeen()]).toEqual([1, 2]);
    vi.stubGlobal("localStorage", memoryStorage({ [KEY]: JSON.stringify({ a: 1 }) }));
    expect(readSeen().size).toBe(0);
  });

  it("never throws when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    expect(readSeen().size).toBe(0);
    expect(() => markSeen([1])).not.toThrow();
  });

  it("remembers seen ids for the session when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    markSeen([4, 7]);
    expect([...readSeen()].sort((a, b) => a - b)).toEqual([4, 7]);
    expect(unseenActive([card(4), card(7), card(9)], readSeen(), now).map((m) => m.assignmentId)).toEqual([9]);
  });

  it("merges stored ids with the session copy", () => {
    const s = memoryStorage({ [KEY]: JSON.stringify([1]) });
    vi.stubGlobal("localStorage", s);
    markSeen([2]);
    s.data.set(KEY, JSON.stringify([1])); // e.g. another tab rewrote the key
    expect([...readSeen()].sort((a, b) => a - b)).toEqual([1, 2]);
  });

  it("never throws when localStorage does not exist (server)", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readSeen().size).toBe(0);
    expect(() => markSeen([1])).not.toThrow();
  });
});

describe("unseenActive", () => {
  it("excludes seen and inactive missions", () => {
    const cards = [
      card(1, { releasedAt: at(-100) }),
      card(2, { releasedAt: at(-5) }),
      card(3, { status: "approved" }),
      card(4, { status: "pending" }),
      card(5, { active: false }),
      card(6, { expiresAt: at(-5) }),
      card(7, { status: "rejected", releasedAt: at(-10) }),
    ];
    expect(unseenActive(cards, new Set([2]), now).map((m) => m.assignmentId)).toEqual([7, 1]);
  });

  it("keeps urgency order: soonest expiry first, then untimed newest first", () => {
    const cards = [
      card(1, { releasedAt: at(-300) }),
      card(2, { expiresAt: at(600) }),
      card(3, { releasedAt: at(-10) }),
      card(4, { expiresAt: at(60) }),
      card(5, { expiresAt: at(120) }),
    ];
    expect(unseenActive(cards, new Set([5]), now).map((m) => m.assignmentId)).toEqual([4, 2, 3, 1]);
  });

  it("is empty when everything was seen", () => {
    expect(unseenActive([card(1), card(2)], new Set([1, 2]), now)).toEqual([]);
  });
});

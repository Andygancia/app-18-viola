import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The module keeps an in-memory fallback for the page session: each test gets a fresh one.
let hasRevealed: typeof import("@/lib/vv/reveal").hasRevealed;
let markRevealed: typeof import("@/lib/vv/reveal").markRevealed;

beforeEach(async () => {
  vi.resetModules();
  ({ hasRevealed, markRevealed } = await import("@/lib/vv/reveal"));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const KEY = "vv18-leaderboard-revealed";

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

describe("hasRevealed / markRevealed", () => {
  it("is false when nothing is stored", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(hasRevealed()).toBe(false);
  });

  it("round-trips through storage with the value \"1\"", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    markRevealed();
    expect(storage.data.get(KEY)).toBe("1");
    expect(hasRevealed()).toBe(true);
  });

  it("reads a value stored by an earlier visit", () => {
    vi.stubGlobal("localStorage", memoryStorage({ [KEY]: "1" }));
    expect(hasRevealed()).toBe(true);
  });

  it("ignores other stored values", () => {
    vi.stubGlobal("localStorage", memoryStorage({ [KEY]: "yes" }));
    expect(hasRevealed()).toBe(false);
  });

  it("never throws when storage throws, and remembers for the session", () => {
    vi.stubGlobal("localStorage", throwing);
    expect(hasRevealed()).toBe(false);
    expect(() => markRevealed()).not.toThrow();
    expect(hasRevealed()).toBe(true);
  });

  it("works without any storage (server)", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(hasRevealed()).toBe(false);
    markRevealed();
    expect(hasRevealed()).toBe(true);
  });
});

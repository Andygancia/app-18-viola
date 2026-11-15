import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getMotionPref,
  isReducedMotion,
  MOTION_SCRIPT,
  resolveMotion,
  setMotionPref,
  type MotionPref,
} from "@/lib/vv/motion";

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

/** A stand-in <html> whose dataset the helpers read and write. */
function fakeDocument(motion?: string) {
  const dataset: Record<string, string> = motion ? { motion } : {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  return dataset;
}

function osReduced(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" && matches })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveMotion", () => {
  const cases: [MotionPref | null, boolean, MotionPref][] = [
    [null, false, "full"],
    [null, true, "reduced"],
    ["reduced", false, "reduced"],
    ["reduced", true, "reduced"],
    ["full", false, "full"],
    ["full", true, "full"],
  ];
  it.each(cases)("pref %s, OS reduced %s → %s", (pref, os, expected) => {
    expect(resolveMotion(pref, os)).toBe(expected);
  });
});

describe("getMotionPref", () => {
  it("is null when nothing is stored (follow the phone)", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(getMotionPref()).toBeNull();
  });

  it("returns the stored choice", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-motion": "reduced" }));
    expect(getMotionPref()).toBe("reduced");
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-motion": "full" }));
    expect(getMotionPref()).toBe("full");
  });

  it("treats an unknown stored value as no choice", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-motion": "maybe" }));
    expect(getMotionPref()).toBeNull();
  });

  it("is null when storage throws or does not exist", () => {
    vi.stubGlobal("localStorage", throwing);
    expect(getMotionPref()).toBeNull();
    vi.stubGlobal("localStorage", undefined);
    expect(getMotionPref()).toBeNull();
  });
});

describe("setMotionPref", () => {
  it("stores the choice under vv18-motion and updates the <html> attribute", () => {
    const s = memoryStorage();
    vi.stubGlobal("localStorage", s);
    const dataset = fakeDocument("full");
    setMotionPref("reduced");
    expect(s.setItem).toHaveBeenCalledWith("vv18-motion", "reduced");
    expect(dataset.motion).toBe("reduced");
    expect(getMotionPref()).toBe("reduced");
    setMotionPref("full");
    expect(dataset.motion).toBe("full");
    expect(getMotionPref()).toBe("full");
  });

  it("still updates the attribute when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    const dataset = fakeDocument();
    expect(() => setMotionPref("reduced")).not.toThrow();
    expect(dataset.motion).toBe("reduced");
  });

  it("does not throw without a document (server)", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("document", undefined);
    expect(() => setMotionPref("full")).not.toThrow();
  });
});

describe("isReducedMotion", () => {
  it("reads the <html> attribute", () => {
    fakeDocument("reduced");
    expect(isReducedMotion()).toBe(true);
    fakeDocument("full");
    expect(isReducedMotion()).toBe(false);
  });

  it("without the attribute, resolves the stored choice and the OS setting", () => {
    fakeDocument();
    vi.stubGlobal("localStorage", memoryStorage());
    osReduced(true);
    expect(isReducedMotion()).toBe(true);
    osReduced(false);
    expect(isReducedMotion()).toBe(false);
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-motion": "reduced" }));
    expect(isReducedMotion()).toBe(true);
  });

  it("is false on the server", () => {
    vi.stubGlobal("document", undefined);
    expect(isReducedMotion()).toBe(false);
  });
});

describe("MOTION_SCRIPT (inline, before paint)", () => {
  const run = () => new Function(MOTION_SCRIPT)();
  const prefs: (MotionPref | null)[] = [null, "reduced", "full"];

  for (const pref of prefs) {
    for (const os of [false, true]) {
      it(`pref ${pref}, OS reduced ${os}: sets data-motion like resolveMotion`, () => {
        vi.stubGlobal("localStorage", memoryStorage(pref ? { "vv18-motion": pref } : {}));
        osReduced(os);
        const dataset = fakeDocument();
        run();
        expect(dataset.motion).toBe(resolveMotion(pref, os));
      });
    }
  }

  it("follows the OS when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    osReduced(true);
    const dataset = fakeDocument();
    expect(run).not.toThrow();
    expect(dataset.motion).toBe("reduced");
  });

  it("never throws, even without matchMedia", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("matchMedia", undefined);
    const dataset = fakeDocument();
    expect(run).not.toThrow();
    // No attribute: the CSS falls back to the media query.
    expect(dataset.motion).toBeUndefined();
  });

  it("is tiny", () => {
    expect(MOTION_SCRIPT.length).toBeLessThan(300);
  });
});

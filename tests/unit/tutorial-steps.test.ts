import { describe, expect, it } from "vitest";
import {
  DEFAULT_WELCOME,
  marksDoneOnArrival,
  readSavedStep,
  resumeStep,
  saveStep,
  clearSavedStep,
  stepsFor,
  swipeAllowed,
} from "@/lib/tutorial/steps";

describe("stepsFor", () => {
  it("guest has 14 steps in order", () => {
    const s = stepsFor("guest");
    expect(s).toHaveLength(14);
    expect(s[0]).toBe("benvenuto");
    expect(s[13]).toBe("fine");
    expect(s[12]).toBe("notifiche");
    expect(s.slice(4, 12)).toEqual([
      "tour-home",
      "tour-allarme",
      "tour-missioni",
      "tour-malus",
      "tour-classifica",
      "tour-punti",
      "tour-impostazioni",
      "tour-swipe",
    ]);
  });
  it("access has 5 steps", () => {
    expect(stepsFor("access")).toEqual(["benvenuto", "acc-qr", "acc-presenti", "acc-navetta", "fine"]);
  });
});

describe("resumeStep", () => {
  it("resumes at the saved step", () => {
    expect(resumeStep("guest", "tour-missioni", true)).toBe(6);
  });
  it("falls back to profilo without a nickname", () => {
    expect(resumeStep("guest", "tour-missioni", false)).toBe(1);
  });
  it("starts over on unknown or null", () => {
    expect(resumeStep("guest", "bogus", true)).toBe(0);
    expect(resumeStep("guest", null, true)).toBe(0);
  });
  it("does not push back steps up to profilo", () => {
    expect(resumeStep("guest", "profilo", false)).toBe(1);
    expect(resumeStep("guest", "benvenuto", false)).toBe(0);
  });
  it("works for access", () => {
    expect(resumeStep("access", "acc-presenti", false)).toBe(2);
  });
});

describe("marksDoneOnArrival", () => {
  it("guest on notifiche only", () => {
    expect(marksDoneOnArrival("guest", "notifiche")).toBe(true);
    expect(marksDoneOnArrival("guest", "fine")).toBe(false);
  });
  it("access on fine", () => {
    expect(marksDoneOnArrival("access", "fine")).toBe(true);
  });
});

describe("swipeAllowed", () => {
  it("blocks action steps", () => {
    expect(swipeAllowed("profilo")).toBe(false);
    expect(swipeAllowed("regole")).toBe(false);
    expect(swipeAllowed("benvenuto")).toBe(true);
  });
});

describe("saved step storage", () => {
  it("never throws without localStorage", () => {
    expect(readSavedStep()).toBeNull();
    expect(() => saveStep("profilo")).not.toThrow();
    expect(() => clearSavedStep()).not.toThrow();
  });
  it("round-trips with a storage", () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    try {
      saveStep("regole");
      expect(store.get("vv18-tutorial-step")).toBe("regole");
      expect(readSavedStep()).toBe("regole");
      clearSavedStep();
      expect(readSavedStep()).toBeNull();
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe("DEFAULT_WELCOME", () => {
  it("has the agreed copy", () => {
    expect(DEFAULT_WELCOME.title).toBe("Benvenuto a VV18");
    expect(DEFAULT_WELCOME.accessTitle).toBe("Benvenuto, staff");
    expect(DEFAULT_WELCOME.body).toBe(
      "Stasera si gioca. Questa app ti accompagna per tutta la festa: missioni, punti, sorprese. Prenditi un minuto sulla navetta per scoprire come funziona.",
    );
  });
});

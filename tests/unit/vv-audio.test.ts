import { afterEach, describe, expect, it, vi } from "vitest";
import { getAudioPref, setAudioPref } from "@/lib/vv/audio";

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getAudioPref", () => {
  it("defaults to on when nothing is stored", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(getAudioPref()).toBe("on");
  });

  it("returns off when off is stored", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-audio": "off" }));
    expect(getAudioPref()).toBe("off");
  });

  it("returns on when on is stored", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-audio": "on" }));
    expect(getAudioPref()).toBe("on");
  });

  it("treats an unknown stored value as on", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-audio": "maybe" }));
    expect(getAudioPref()).toBe("on");
  });

  it("returns on when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    expect(getAudioPref()).toBe("on");
  });

  it("returns on when localStorage does not exist (server)", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(getAudioPref()).toBe("on");
  });
});

describe("setAudioPref", () => {
  it("writes the value under vv18-audio", () => {
    const s = memoryStorage();
    vi.stubGlobal("localStorage", s);
    setAudioPref("off");
    expect(s.setItem).toHaveBeenCalledWith("vv18-audio", "off");
    expect(getAudioPref()).toBe("off");
    setAudioPref("on");
    expect(getAudioPref()).toBe("on");
  });

  it("does not throw when storage throws", () => {
    vi.stubGlobal("localStorage", throwing);
    expect(() => setAudioPref("off")).not.toThrow();
  });
});

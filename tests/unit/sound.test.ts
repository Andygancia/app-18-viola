import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Sound = typeof import("@/lib/vv/sound");

/** Records every oscillator started, with its waveform and start frequency. */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: AudioContextState = "suspended";
  currentTime = 0;
  destination = {};
  started: { type: string; freq: number; at: number }[] = [];
  resume = vi.fn(() => {
    this.state = "running";
    return Promise.resolve();
  });
  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createOscillator() {
    const osc = {
      type: "sine",
      freq: 0,
      frequency: {
        setValueAtTime: (v: number) => {
          osc.freq = v;
        },
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: (n: unknown) => n,
      start: (at: number) => this.started.push({ type: osc.type, freq: osc.freq, at }),
      stop: vi.fn(),
    };
    return osc;
  }
  createGain() {
    return {
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: (n: unknown) => n,
    };
  }
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

/** A minimal window that keeps its listeners so a test can fire a gesture. */
function fakeWindow(extra: Record<string, unknown> = {}) {
  const listeners = new Map<string, Set<() => void>>();
  return {
    AudioContext: FakeAudioContext,
    addEventListener: vi.fn((type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: () => void) => {
      listeners.get(type)?.delete(fn);
    }),
    fire(type: string) {
      listeners.get(type)?.forEach((fn) => fn());
    },
    count() {
      let n = 0;
      listeners.forEach((s) => (n += s.size));
      return n;
    },
    ...extra,
  };
}

let sound: Sound;

beforeEach(async () => {
  FakeAudioContext.instances = [];
  vi.resetModules();
  sound = await import("@/lib/vv/sound");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function started() {
  return FakeAudioContext.instances.flatMap((c) => c.started);
}

describe("playSound", () => {
  it("plays nothing before the first gesture", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    sound.playSound("alarm");
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(started()).toHaveLength(0);
  });

  it("after a gesture, alarm schedules its 4 square tones", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    win.fire("pointerdown");
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].resume).toHaveBeenCalled();
    sound.playSound("alarm");
    expect(started()).toEqual([
      { type: "square", freq: 990, at: 0 },
      { type: "square", freq: 1320, at: 0.18 },
      { type: "square", freq: 990, at: 0.5 },
      { type: "square", freq: 1320, at: 0.68 },
    ]);
  });

  it("a key press also unlocks", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    win.fire("keydown");
    sound.playSound("access");
    expect(started().map((s) => s.freq)).toEqual([880, 1320]);
  });

  it("schedules the right number of tones for every recipe", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    win.fire("pointerdown");
    const ctx = FakeAudioContext.instances[0];
    const counts: Record<string, number> = {};
    for (const name of ["alarm", "collective", "success", "expired", "access", "notify"] as const) {
      ctx.started = [];
      sound.playSound(name);
      counts[name] = ctx.started.length;
    }
    expect(counts).toEqual({ alarm: 4, collective: 4, success: 5, expired: 2, access: 2, notify: 1 });
  });

  it("plays nothing when the Audio preference is off", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-audio": "off" }));
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    win.fire("pointerdown");
    sound.playSound("alarm");
    sound.playSound("success");
    expect(started()).toHaveLength(0);
  });

  it("reuses one context across gestures", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    win.fire("pointerdown");
    win.fire("keydown");
    win.fire("pointerdown");
    expect(FakeAudioContext.instances).toHaveLength(1);
  });

  it("never throws when AudioContext is missing", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow({ AudioContext: undefined });
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    expect(() => win.fire("pointerdown")).not.toThrow();
    expect(() => sound.playSound("alarm")).not.toThrow();
  });

  it("never throws when the AudioContext constructor or a node throws", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const Broken = function () {
      throw new Error("NotSupportedError");
    };
    const win = fakeWindow({ AudioContext: Broken });
    vi.stubGlobal("window", win);
    sound.installSoundUnlock();
    expect(() => win.fire("pointerdown")).not.toThrow();
    expect(() => sound.playSound("alarm")).not.toThrow();
  });

  it("never throws on the server (no window)", () => {
    vi.stubGlobal("window", undefined);
    expect(() => sound.playSound("alarm")).not.toThrow();
    expect(() => sound.installSoundUnlock()()).not.toThrow();
  });

  it("cleanup removes the gesture listeners", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const win = fakeWindow();
    vi.stubGlobal("window", win);
    const cleanup = sound.installSoundUnlock();
    expect(win.count()).toBeGreaterThan(0);
    cleanup();
    expect(win.count()).toBe(0);
    win.fire("pointerdown");
    expect(FakeAudioContext.instances).toHaveLength(0);
  });
});

describe("vibrateAlarm", () => {
  it("vibrates 200-100-200", () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal("navigator", { vibrate });
    sound.vibrateAlarm();
    expect(vibrate).toHaveBeenCalledWith([200, 100, 200]);
  });

  it("vibrates even when the Audio preference is off", () => {
    vi.stubGlobal("localStorage", memoryStorage({ "vv18-audio": "off" }));
    const vibrate = vi.fn(() => true);
    vi.stubGlobal("navigator", { vibrate });
    sound.vibrateAlarm();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("is safe when vibrate is missing, throws, or there is no navigator", () => {
    vi.stubGlobal("navigator", {});
    expect(() => sound.vibrateAlarm()).not.toThrow();
    vi.stubGlobal("navigator", {
      vibrate: () => {
        throw new Error("blocked");
      },
    });
    expect(() => sound.vibrateAlarm()).not.toThrow();
    vi.stubGlobal("navigator", undefined);
    expect(() => sound.vibrateAlarm()).not.toThrow();
  });
});

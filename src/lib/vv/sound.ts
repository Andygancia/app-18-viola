import { getAudioPref } from "./audio";

export type SoundName = "alarm" | "collective" | "success" | "expired" | "access" | "notify";

/**
 * Short synthesized sounds (Web Audio, no files). One shared context, created and resumed
 * inside a user gesture: phones only allow sound after the first tap, so until then
 * playSound does nothing. Gated by the Audio toggle; every error is swallowed.
 */

let ctx: AudioContext | null = null;
let unlocked = false;

function hasWindow(): boolean {
  return typeof window !== "undefined" && !!window;
}

function createContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctx ? new Ctx() : null;
  } catch {
    return null;
  }
}

/** Resumes a suspended or interrupted (iOS) context; resume() may reject without a gesture. */
function wake(c: AudioContext) {
  if (c.state === "running" || c.state === "closed") return;
  try {
    void Promise.resolve(c.resume()).catch(() => {});
  } catch {
    // Sound is optional.
  }
}

/** Runs inside a user gesture: the only moment browsers let a context start. */
function onGesture() {
  try {
    if (!ctx) ctx = createContext();
    if (!ctx) return;
    unlocked = true;
    wake(ctx);
  } catch {
    // Sound is optional.
  }
}

// Recipes copied exactly from the approved test page (.superpowers/brainstorm/piece6/vv18-suoni.html).
function tone(
  c: AudioContext,
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType = "square",
  gain = 0.08,
  slideTo?: number,
) {
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime + start;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const RECIPES: Record<SoundName, (c: AudioContext) => void> = {
  alarm(c) {
    [0, 0.18, 0.5, 0.68].forEach((s, i) => tone(c, i % 2 ? 1320 : 990, s, 0.12, "square", 0.07));
  },
  collective(c) {
    [0, 0.22, 0.44].forEach((s, i) => tone(c, 660 + i * 220, s, 0.18, "sawtooth", 0.06, 880 + i * 220));
    tone(c, 1320, 0.7, 0.35, "square", 0.07);
  },
  success(c) {
    [523, 659, 784, 1047].forEach((f, i) => tone(c, f, i * 0.09, 0.22, "triangle", 0.12));
    tone(c, 1568, 0.38, 0.4, "sine", 0.06);
  },
  expired(c) {
    tone(c, 330, 0, 0.18, "sawtooth", 0.07, 220);
    tone(c, 196, 0.2, 0.32, "sawtooth", 0.07, 140);
  },
  access(c) {
    tone(c, 880, 0, 0.09, "sine", 0.1);
    tone(c, 1320, 0.1, 0.16, "sine", 0.1);
  },
  // The in-app notification ding, unchanged from NotificationListener.
  notify(c) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, c.currentTime);
    g.gain.setValueAtTime(0.2, c.currentTime);
    g.gain.linearRampToValueAtTime(0, c.currentTime + 0.2);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime);
    o.stop(c.currentTime + 0.2);
  },
};

/** Plays a sound once, now. Does nothing when Audio is off, before the first tap, or without Web Audio. */
export function playSound(name: SoundName): void {
  try {
    if (!unlocked || !ctx || ctx.state === "closed") return;
    if (getAudioPref() !== "on") return;
    wake(ctx);
    RECIPES[name](ctx);
  } catch {
    // Sound is optional.
  }
}

const GESTURES = ["pointerdown", "pointerup", "touchend", "keydown"] as const;

/**
 * Listens for user gestures and starts (or wakes) the shared context inside them.
 * The listeners stay on: iOS suspends the context when the app goes to the background,
 * and only another gesture can wake it. Returns the cleanup.
 */
export function installSoundUnlock(): () => void {
  if (!hasWindow()) return () => {};
  const opts = { capture: true, passive: true } as const;
  try {
    for (const type of GESTURES) window.addEventListener(type, onGesture, opts);
  } catch {
    // No listeners, no sound.
  }
  return () => {
    try {
      for (const type of GESTURES) window.removeEventListener(type, onGesture, opts);
    } catch {
      // Nothing to clean.
    }
  };
}

/** Mission alarm vibration (Android; iPhone ignores it). Independent of the Audio toggle. */
export function vibrateAlarm(): void {
  try {
    navigator?.vibrate?.([200, 100, 200]);
  } catch {
    // Vibration is optional.
  }
}

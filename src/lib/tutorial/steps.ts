export type TutorialPath = "guest" | "access";

export type StepId =
  | "benvenuto"
  | "profilo"
  | "regole"
  | "malus"
  | "tour-home"
  | "tour-allarme"
  | "tour-missioni"
  | "tour-malus"
  | "tour-classifica"
  | "tour-punti"
  | "tour-impostazioni"
  | "tour-swipe"
  | "notifiche"
  | "fine"
  | "acc-qr"
  | "acc-presenti"
  | "acc-navetta";

const GUEST_STEPS: StepId[] = [
  "benvenuto",
  "profilo",
  "regole",
  "malus",
  "tour-home",
  "tour-allarme",
  "tour-missioni",
  "tour-malus",
  "tour-classifica",
  "tour-punti",
  "tour-impostazioni",
  "tour-swipe",
  "notifiche",
  "fine",
];

const ACCESS_STEPS: StepId[] = ["benvenuto", "acc-qr", "acc-presenti", "acc-navetta", "fine"];

const STORAGE_KEY = "vv18-tutorial-step";

export const DEFAULT_WELCOME = {
  title: "Benvenuto a VV18",
  accessTitle: "Benvenuto, staff",
  body: "Stasera si gioca. Questa app ti accompagna per tutta la festa: missioni, punti, sorprese. Prenditi un minuto sulla navetta per scoprire come funziona.",
};

export function stepsFor(path: TutorialPath): StepId[] {
  return path === "guest" ? [...GUEST_STEPS] : [...ACCESS_STEPS];
}

/** Index to reopen at: the saved step, or the profile step if a guest got past it without a nickname. */
export function resumeStep(path: TutorialPath, saved: string | null, hasNickname: boolean): number {
  const steps = stepsFor(path);
  const found = saved === null ? -1 : steps.indexOf(saved as StepId);
  const index = found < 0 ? 0 : found;
  if (path === "guest") {
    const profilo = steps.indexOf("profilo");
    if (index > profilo && !hasNickname) return profilo;
  }
  return index;
}

/** Whether arriving on this step completes the first run. */
export function marksDoneOnArrival(path: TutorialPath, id: StepId): boolean {
  return path === "guest" ? id === "notifiche" : id === "fine";
}

/** Steps that need an action cannot be swiped past. */
export function swipeAllowed(id: StepId): boolean {
  return id !== "profilo" && id !== "regole";
}

/** The step saved on this device, or null. Never throws. */
export function readSavedStep(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // No storage (server, private mode, blocked site data).
    return null;
  }
}

export function saveStep(id: StepId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Without storage the tutorial just restarts on reopen.
  }
}

export function clearSavedStep(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear without storage.
  }
}

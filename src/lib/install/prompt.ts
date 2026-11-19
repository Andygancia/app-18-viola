/**
 * Android's one-tap install: Chrome fires `beforeinstallprompt` once, early, and the event
 * can be replayed later from a button. It is captured here at module level so it is kept
 * even if it arrives before the guide is on screen.
 */

type InstallOutcome = "accepted" | "dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: InstallOutcome }>;
};

let registered = false;
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const subscribers = new Set<() => void>();

function notify() {
  for (const cb of subscribers) cb();
}

/** Registers the listeners once; does nothing on the server. */
export function installPromptListener(): void {
  if (registered || typeof window === "undefined") return;
  registered = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep Chrome's own mini-infobar away: the guide offers the button
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export function getDeferredPrompt(): BeforeInstallPromptEvent | null {
  return deferred;
}

/** True once `appinstalled` fired or the guest accepted the prompt. */
export function isInstalled(): boolean {
  return installed;
}

/** Shape fits useSyncExternalStore. */
export function subscribeInstall(cb: () => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

export async function promptInstall(): Promise<InstallOutcome | "unavailable"> {
  const e = deferred;
  if (!e) return "unavailable";
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === "accepted") installed = true;
    return outcome;
  } finally {
    // The event can be used only once.
    deferred = null;
    notify();
  }
}

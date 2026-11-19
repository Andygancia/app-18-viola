import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type PromptModule = typeof import("@/lib/install/prompt");

let target: EventTarget;

async function load(): Promise<PromptModule> {
  const mod = await import("@/lib/install/prompt");
  mod.installPromptListener();
  return mod;
}

function fireBeforeInstall(outcome: "accepted" | "dismissed") {
  const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string }>;
  };
  e.prompt = vi.fn(async () => {});
  e.userChoice = Promise.resolve({ outcome });
  target.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  vi.resetModules();
  target = new EventTarget();
  vi.stubGlobal("window", target);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("install prompt capture", () => {
  it("is unavailable until Chrome offers the prompt", async () => {
    const m = await load();
    expect(m.getDeferredPrompt()).toBeNull();
    expect(await m.promptInstall()).toBe("unavailable");
  });

  it("captures the event, stops Chrome's own banner and notifies", async () => {
    const m = await load();
    const cb = vi.fn();
    m.subscribeInstall(cb);
    const e = fireBeforeInstall("accepted");
    expect(e.defaultPrevented).toBe(true);
    expect(m.getDeferredPrompt()).toBe(e);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("accepted marks installed; the event is single-use", async () => {
    const m = await load();
    const e = fireBeforeInstall("accepted");
    expect(await m.promptInstall()).toBe("accepted");
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(m.isInstalled()).toBe(true);
    expect(m.getDeferredPrompt()).toBeNull();
    expect(await m.promptInstall()).toBe("unavailable");
  });

  it("dismissed leaves it not installed and drops the event", async () => {
    const m = await load();
    fireBeforeInstall("dismissed");
    expect(await m.promptInstall()).toBe("dismissed");
    expect(m.isInstalled()).toBe(false);
    expect(m.getDeferredPrompt()).toBeNull();
  });

  it("appinstalled marks installed and notifies; unsubscribe stops callbacks", async () => {
    const m = await load();
    const cb = vi.fn();
    const off = m.subscribeInstall(cb);
    target.dispatchEvent(new Event("appinstalled"));
    expect(m.isInstalled()).toBe(true);
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    fireBeforeInstall("accepted");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("registers the listeners only once", async () => {
    const m = await load();
    m.installPromptListener();
    const cb = vi.fn();
    m.subscribeInstall(cb);
    fireBeforeInstall("accepted");
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

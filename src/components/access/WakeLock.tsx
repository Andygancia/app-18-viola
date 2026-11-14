"use client";

import { useEffect } from "react";

type Sentinel = { release(): Promise<void> };
type WakeLockApi = { request(type: "screen"): Promise<Sentinel> };

/** Keeps the screen on while the page is visible, where the Screen Wake Lock API exists. */
export function WakeLock() {
  useEffect(() => {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) return;
    let sentinel: Sentinel | null = null;
    let active = true;

    async function request() {
      if (document.visibilityState !== "visible") return;
      try {
        const s = await api!.request("screen");
        if (active) sentinel = s;
        else void s.release().catch(() => {});
      } catch {
        // Denied (low battery, unsupported context): stay silent.
      }
    }

    // The lock is dropped whenever the page is hidden: take it again on return.
    function onVisibility() {
      if (document.visibilityState === "visible") void request();
    }

    void request();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release().catch(() => {});
    };
  }, []);
  return null;
}

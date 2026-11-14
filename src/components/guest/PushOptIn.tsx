"use client";

import { useEffect, useState } from "react";
import { deletePushSubscription, savePushSubscription } from "@/lib/push/actions";
import {
  getPushSupport,
  isIOS,
  pushOptInView,
  pushToggleState,
  type PushSupport,
  type PushToggleState,
} from "@/lib/push/support";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const OFF_KEY = "push-disabled";

function isDisabledByUser(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

function setDisabledByUser(off: boolean) {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {
    // Without storage the choice only lasts until the next visit.
  }
}

function readSupport(): PushSupport {
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const hasNotification = "Notification" in window;
  const support = getPushSupport({
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification,
    isIOS: isIOS(navigator.userAgent, navigator.maxTouchPoints),
    isStandalone: standalone,
    permission: hasNotification ? Notification.permission : null,
  });
  // The browser permission stays "granted" after "Disattiva": show the opt-in again.
  return support === "granted" && isDisabledByUser() ? "prompt" : support;
}

async function subscribeAndSave(): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  let sub = await registration.pushManager.getSubscription();
  if (!sub) {
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("Bad subscription");
  await savePushSubscription({
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
}

export type PushToggle = {
  state: PushToggleState;
  error: boolean;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
};

/**
 * Push subscription state and actions for the settings sheet. Mount it once per page
 * (the sheet is always mounted): when permission is already granted it re-saves the
 * subscription for the signed-in user, as the old Home opt-in did.
 */
export function usePushToggle(): PushToggle {
  const [support, setSupport] = useState<PushSupport | null>(null);
  // null = not checked yet, true = a subscription exists, false = subscribing failed.
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return;
    const s = readSupport();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capabilities are only known after mount
    setSupport(s);
    if (s === "granted") {
      subscribeAndSave().then(
        () => setSubscribed(true),
        () => {
          setSubscribed(false);
          setError(true);
        },
      );
    }
  }, []);

  async function enable() {
    setError(false);
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setSupport(readSupport());
        return;
      }
      setDisabledByUser(false);
      await subscribeAndSave();
      setSubscribed(true);
      setSupport(readSupport());
    } catch {
      // The permission alone is not "active": keep the toggle off, with the error.
      setSubscribed(false);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setError(false);
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await deletePushSubscription(endpoint);
      }
      setDisabledByUser(true);
      setSubscribed(null);
      setSupport(readSupport());
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return {
    state: pushToggleState(pushOptInView(!!VAPID_PUBLIC_KEY, support, subscribed), support, subscribed),
    error,
    busy,
    enable,
    disable,
  };
}

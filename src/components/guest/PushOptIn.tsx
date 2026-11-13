"use client";

import { useEffect, useState } from "react";
import { InstallGuide } from "@/components/guest/InstallGuide";
import { deletePushSubscription, savePushSubscription } from "@/lib/push/actions";
import { getPushSupport, isIOS, pushOptInView, type PushSupport } from "@/lib/push/support";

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

export function PushOptIn() {
  const [support, setSupport] = useState<PushSupport | null>(null);
  // null = not checked yet, true = a subscription exists, false = subscribing failed.
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [error, setError] = useState(false);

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

  const view = pushOptInView(!!VAPID_PUBLIC_KEY, support, subscribed);
  if (view === "hidden") return null;
  if (view === "install") return <InstallGuide />;

  async function enable() {
    setError(false);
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
      // Keep the prompt visible with the error: the permission alone is not "active".
      setSubscribed(false);
      setError(true);
    }
  }

  async function disable() {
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
    }
  }

  const box = "rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900";
  if (view === "denied") {
    return (
      <p className={box}>
        Hai bloccato le notifiche. Puoi riattivarle dalle impostazioni del browser.
      </p>
    );
  }
  if (view === "active") {
    return (
      <p className={`${box} flex items-center justify-between`}>
        <span>Notifiche attive</span>
        <button type="button" onClick={disable} className="underline">
          Disattiva
        </button>
      </p>
    );
  }
  return (
    <section className={box}>
      <p>Vuoi ricevere una notifica quando arrivano nuove missioni?</p>
      <button
        type="button"
        onClick={enable}
        className="mt-2 rounded-lg bg-pink-600 px-3 py-2 font-semibold text-white"
      >
        Attiva notifiche
      </button>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          Non è stato possibile attivare le notifiche, riprova.
        </p>
      )}
    </section>
  );
}

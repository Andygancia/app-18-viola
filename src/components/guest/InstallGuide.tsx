"use client";

import { useState } from "react";

const KEY = "install-guide-dismissed";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function InstallGuide() {
  const [hidden, setHidden] = useState(readDismissed);
  if (hidden) return null;

  function dismiss() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Private mode: just hide it for this visit.
    }
    setHidden(true);
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900">
      <p className="font-semibold">Per ricevere le notifiche su iPhone:</p>
      <ol className="my-2 list-decimal space-y-1 pl-5">
        <li>tocca Condividi (il quadrato con la freccia)</li>
        <li>scegli «Aggiungi alla schermata Home»</li>
        <li>apri la Festa dall&apos;icona e attiva le notifiche.</li>
      </ol>
      <p>Dovrai rientrare con il PIN o con Face ID.</p>
      <button
        type="button"
        onClick={dismiss}
        className="mt-2 rounded-lg bg-zinc-900 px-3 py-2 text-white"
      >
        Ho capito
      </button>
    </section>
  );
}

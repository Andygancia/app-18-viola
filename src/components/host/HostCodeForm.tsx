"use client";

import { useState, useTransition } from "react";
import { changeHostCode } from "@/app/host/actions";

/** Host form to replace the login code with a new 8-digit one. */
export function HostCodeForm() {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("current") ?? "");
    const next = String(data.get("next") ?? "");
    const repeat = String(data.get("repeat") ?? "");
    setSaved(false);
    if (next !== repeat) {
      setError("I due codici non coincidono");
      return;
    }
    start(async () => {
      try {
        const res = await changeHostCode({ current, next });
        if (res.error) {
          setError(res.error);
          return;
        }
        setError(null);
        setSaved(true);
        form.reset();
      } catch {
        setError("Salvataggio non riuscito");
      }
    });
  }

  const field = {
    type: "password",
    inputMode: "numeric",
    autoComplete: "off",
    required: true,
    className: "hv-input",
  } as const;

  return (
    <form onSubmit={onSubmit} className="hv-card flex flex-col gap-3">
      <h2 className="hv-section-title">Il tuo codice di accesso</h2>
      <label className="flex flex-col gap-1">
        <span className="hv-label">Codice attuale</span>
        <input name="current" {...field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="hv-label">Nuovo codice (8 cifre)</span>
        <input name="next" {...field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="hv-label">Ripeti il nuovo codice</span>
        <input name="repeat" {...field} />
      </label>
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className="hv-btn">
          Cambia codice
        </button>
        {saved && !error && <span className="text-sm text-vv-ok">Codice cambiato</span>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
    </form>
  );
}

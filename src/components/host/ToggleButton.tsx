"use client";

import { useTransition } from "react";

export function ToggleButton({
  on,
  labelOn,
  labelOff,
  action,
}: {
  on: boolean;
  labelOn: string;
  labelOff: string;
  action: (next: boolean) => Promise<void>;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={pending}
      onClick={() => start(() => action(!on))}
      className={`rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50 ${
        on ? "border-green-700 bg-green-100 text-green-900" : "border-zinc-300 bg-white text-zinc-900"
      }`}
    >
      {on ? labelOn : labelOff}
    </button>
  );
}

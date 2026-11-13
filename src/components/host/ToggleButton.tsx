"use client";

import { useSafeTransition } from "@/lib/client/safe-action";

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
  const { pending, error, run } = useSafeTransition();
  return (
    <>
    <button
      type="button"
      aria-pressed={on}
      disabled={pending}
      onClick={() => run(() => action(!on))}
      className={`rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50 ${
        on ? "border-green-700 bg-green-100 text-green-900" : "border-zinc-300 bg-white text-zinc-900"
      }`}
    >
      {on ? labelOn : labelOff}
    </button>
    {error && (
      <span role="alert" className="ml-2 text-sm text-red-600">
        {error}
      </span>
    )}
    </>
  );
}

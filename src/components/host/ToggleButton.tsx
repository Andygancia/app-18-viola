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
      className={`hv-btn-sm ${on ? "hv-btn" : "hv-btn-quiet"}`}
    >
      {on ? labelOn : labelOff}
    </button>
    {error && (
      <span role="alert" className="ml-2 text-sm text-vv-ko">
        {error}
      </span>
    )}
    </>
  );
}

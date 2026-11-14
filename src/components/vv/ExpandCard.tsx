"use client";

import { useState, type ReactNode } from "react";

/**
 * Collapsible VV18 card: a one-line row (icon, title, short meta) that opens in place.
 * Native <details>, so it still opens and closes before hydration.
 * `defaultOpen` applies on mount only: later changes (e.g. a revalidation after accepting
 * the rules) never force the card open or shut over what the user sees.
 */
export function ExpandCard({
  icon,
  title,
  meta,
  defaultOpen = false,
  children,
}: {
  icon: ReactNode;
  title: string;
  /** Right-hand text, e.g. "1/3"; defaults to "Apri ›" / "Chiudi". */
  meta?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  // Frozen at mount, so React never rewrites the native open state afterwards.
  const [initialOpen] = useState(defaultOpen);
  return (
    <details open={initialOpen} className="vv-card group p-0">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2.5 text-[15px] font-medium">
          <span className="flex text-vv-lilac">{icon}</span>
          {title}
        </span>
        <span className="shrink-0 text-[13px] text-vv-text2">
          {meta ?? (
            <>
              <span className="group-open:hidden">Apri ›</span>
              <span className="hidden group-open:inline">Chiudi</span>
            </>
          )}
        </span>
      </summary>
      <div className="flex flex-col gap-4 px-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

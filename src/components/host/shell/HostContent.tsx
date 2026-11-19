"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Inner host pages keep their light styling on a white panel inside the dark shell.
 * The dashboard (`/host`) is dark itself; the projector screen is a fixed overlay of its own.
 */
export function HostContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const projector = useSearchParams().get("proiettore") === "1";
  if (pathname === "/host" || projector) return <>{children}</>;
  return (
    // scheme-light: native inputs and scrollbars stay light inside the dark .vv-theme wrapper.
    <div className="flex flex-col gap-4 rounded-2xl bg-white p-4 text-zinc-900 scheme-light sm:p-6 print:rounded-none print:p-0">
      {children}
    </div>
  );
}

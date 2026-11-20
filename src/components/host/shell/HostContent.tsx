"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Every host page is dark (VV18) and renders straight on the shell, dashboard included.
 * The projector screen is a fixed overlay of its own, so it gets no wrapper.
 */
export function HostContent({ children }: { children: ReactNode }) {
  const projector = useSearchParams().get("proiettore") === "1";
  if (projector) return <>{children}</>;
  return <div className="flex flex-col gap-4 print:bg-white print:text-black">{children}</div>;
}

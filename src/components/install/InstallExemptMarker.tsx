"use client";

import { useEffect } from "react";
import { markExempt } from "@/lib/install/gate";

/**
 * Marks this browser as a staff phone, so the install guide never blocks it. Render it only
 * after the role check (access account or host), never for someone who could be redirected.
 */
export function InstallExemptMarker() {
  useEffect(() => {
    markExempt();
  }, []);
  return null;
}

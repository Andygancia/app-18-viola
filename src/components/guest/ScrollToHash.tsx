"use client";

import { useEffect } from "react";

/**
 * Scrolls to the element named by the URL hash (e.g. /missioni#m-12) once it exists.
 * The mission list streams in under Suspense, after Next.js has already tried its own hash
 * scroll, so this runs when the list mounts.
 */
export function ScrollToHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);
  return null;
}

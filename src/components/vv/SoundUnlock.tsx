"use client";

import { useEffect } from "react";
import { installSoundUnlock } from "@/lib/vv/sound";

/** Starts the shared sound context on the first tap anywhere in the app. Renders nothing. */
export function SoundUnlock() {
  useEffect(() => installSoundUnlock(), []);
  return null;
}

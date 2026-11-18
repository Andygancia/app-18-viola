"use client";

import { useEffect } from "react";

/** Full-screen zoom of the profile photo. Any tap closes it (no button); Escape too. */
export function AvatarZoom({ url, open, onClose }: { url: string; open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto profilo"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm motion-safe:animate-[vv-fade-in_220ms_ease-out_both]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        className="aspect-square w-[70vw] max-w-[300px] rounded-full border-2 border-vv-violet object-cover"
      />
    </div>
  );
}

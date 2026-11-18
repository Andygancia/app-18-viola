"use client";

import { useEffect, useRef, useState } from "react";
import { IconBell } from "@/components/vv/icons";
import { markNotificationsRead } from "@/lib/push/actions";

export type NotificationItem = {
  id: number;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export function NotificationBell({ items }: { items: NotificationItem[] }) {
  const [open, setOpen] = useState(false);
  const [clearedUpTo, setClearedUpTo] = useState(0);
  const unread = items.filter((n) => !n.read_at && n.id > clearedUpTo).length;
  const rootRef = useRef<HTMLDivElement>(null);

  // While open, a tap anywhere outside the bell and its panel (or Escape) closes it.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      setClearedUpTo(Math.max(...items.map((n) => n.id)));
      void markNotificationsRead().catch(() => {});
    }
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifiche, ${unread} non lette` : "Notifiche"}
        className={`relative flex h-10 w-10 items-center justify-center rounded-[10px] border text-vv-lilac transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac ${
          open ? "border-vv-violet" : "border-[#3a2a4f] hover:border-vv-violet/60"
        }`}
      >
        <IconBell size={17} />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-vv-violet px-1 text-center font-vv-mono text-[11px] font-medium leading-5 text-white shadow-[0_0_8px_rgb(168_85_247/0.6)]">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 max-h-96 w-72 max-w-[calc(100vw-32px)] overflow-y-auto rounded-2xl border border-vv-violet/35 bg-vv-card p-2 text-vv-text shadow-[0_10px_30px_rgb(0_0_0/0.5),0_0_20px_rgb(168_85_247/0.2)]">
          <p className="vv-label px-2 pb-1 pt-1">AVVISI</p>
          {items.length === 0 ? (
            <p className="p-2 text-sm text-vv-text2">Nessuna notifica.</p>
          ) : (
            <ul className="divide-y divide-[#2c1f3d]">
              {items.map((n) => (
                <li key={n.id} className="p-2">
                  <p className="text-sm font-semibold">{n.title}</p>
                  <p className="text-sm text-vv-text2">{n.body}</p>
                  <p className="mt-0.5 font-vv-mono text-[11px] text-vv-text2">
                    {new Date(n.created_at).toLocaleTimeString("it-IT", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

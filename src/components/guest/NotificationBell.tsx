"use client";

import { useState } from "react";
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

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      setClearedUpTo(Math.max(...items.map((n) => n.id)));
      void markNotificationsRead().catch(() => {});
    }
  }

  return (
    <div className="relative self-end">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifiche, ${unread} non lette` : "Notifiche"}
        className="relative rounded-full border border-zinc-200 bg-white px-3 py-2 text-zinc-900"
      >
        <span aria-hidden>🔔</span>
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-pink-600 px-1 text-center text-xs font-semibold text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 max-h-96 w-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-2 text-zinc-900 shadow-lg">
          {items.length === 0 ? (
            <p className="p-2 text-sm text-zinc-600">Nessuna notifica.</p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {items.map((n) => (
                <li key={n.id} className="p-2">
                  <p className="text-sm font-semibold">{n.title}</p>
                  <p className="text-sm">{n.body}</p>
                  <p className="text-xs text-zinc-500">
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

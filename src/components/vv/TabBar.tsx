"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { IconLock, IconPodium } from "./icons";

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export type GuestTab = { href: string; label: string; icon: ReactNode };

/** The guest tabs, in order (the tab bar and the swipe between tabs share it). */
export function guestTabs(leaderboardLocked: boolean): GuestTab[] {
  return [
    { href: "/home", label: "Home", icon: <span className="text-[17px] leading-none">⌂</span> },
    { href: "/missioni", label: "Missioni", icon: <span className="text-[17px] leading-none">◎</span> },
    { href: "/malus", label: "Malus", icon: <span className="text-[17px] leading-none">⚠</span> },
    {
      href: "/leaderboard",
      label: "Classifica",
      icon: leaderboardLocked ? <IconLock size={18} /> : <IconPodium size={18} />,
    },
  ];
}

/**
 * Fixed bottom navigation of the guest shell: Home / Missioni / Malus / Classifica.
 * Every `router.refresh()` clears the prefetched tabs and these links fetch them again.
 */
export function TabBar({ leaderboardLocked = true }: { leaderboardLocked?: boolean }) {
  const pathname = usePathname();
  const tabs = guestTabs(leaderboardLocked);

  return (
    <nav
      aria-label="Sezioni"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#2c1f3d] bg-[#120b1c] pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex h-16 w-full max-w-sm">
        {tabs.map((t) => {
          const active = isActive(pathname, t.href);
          return (
            <li key={t.href} className="flex flex-1">
              <Link
                href={t.href}
                // Per-link prefetch: carries the tab's private-cached data (request-data.ts), so a
                // switch renders from the browser cache (stale <= 60 s) instead of a round trip.
                prefetch={true}
                aria-current={active ? "page" : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-[3px] text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-vv-lilac ${
                  active ? "text-vv-violet" : "text-vv-text2 hover:text-vv-lilac"
                }`}
              >
                <span aria-hidden="true" className="flex h-5 items-center">
                  {t.icon}
                </span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { IconLock, IconPodium } from "./icons";

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Fixed bottom navigation of the guest shell: Home / Missioni / Malus / Classifica.
 * Every `router.refresh()` clears the prefetched tabs and these links fetch them again.
 */
export function TabBar({ leaderboardLocked = true }: { leaderboardLocked?: boolean }) {
  const pathname = usePathname();
  const tabs: { href: string; label: string; icon: ReactNode }[] = [
    { href: "/home", label: "Home", icon: <span className="text-[17px] leading-none">⌂</span> },
    { href: "/missioni", label: "Missioni", icon: <span className="text-[17px] leading-none">◎</span> },
    { href: "/malus", label: "Malus", icon: <span className="text-[17px] leading-none">⚠</span> },
    {
      href: "/leaderboard",
      label: "Classifica",
      icon: leaderboardLocked ? <IconLock size={18} /> : <IconPodium size={18} />,
    },
  ];

  useSwipeBetweenTabs(
    pathname,
    tabs.map((t) => t.href),
  );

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

/** Horizontal distance (px) a swipe needs, and the width of the screen-edge band it must start in. */
const SWIPE_MIN_DX = 60;
const EDGE_BAND = 40;
const SWIPE_MAX_MS = 1000;

/** True when the touch starts somewhere a horizontal swipe means something else. */
function swipeBlocked(target: EventTarget | null): boolean {
  if (document.querySelector("dialog[open], [aria-modal='true']")) return true;
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select, [contenteditable='true'], [data-no-swipe]")) return true;
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    const ox = getComputedStyle(el).overflowX;
    if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}

/**
 * Edge swipe on a top-level tab page (Home, Missioni, Malus, Classifica): from the right edge
 * towards the centre goes to the next tab, from the left edge to the previous one. Swipes that
 * start away from the edges do nothing. Sub-pages (e.g. a mission's detail) are left alone.
 */
function useSwipeBetweenTabs(pathname: string, hrefs: string[]) {
  const router = useRouter();
  const index = hrefs.indexOf(pathname);
  const key = hrefs.join("|");

  useEffect(() => {
    if (index < 0) return;
    const order = key.split("|");
    let start: { x: number; y: number; t: number; side: "left" | "right" } | null = null;

    function onStart(e: TouchEvent) {
      const t = e.touches[0];
      const side =
        t.clientX <= EDGE_BAND ? "left" : t.clientX >= window.innerWidth - EDGE_BAND ? "right" : null;
      if (e.touches.length !== 1 || !side || swipeBlocked(e.target)) {
        start = null;
        return;
      }
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp, side };
    }

    function onEnd(e: TouchEvent) {
      const s = start;
      start = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) < SWIPE_MIN_DX || Math.abs(dx) < 2 * Math.abs(dy)) return;
      if (e.timeStamp - s.t > SWIPE_MAX_MS) return;
      if (window.getSelection()?.toString()) return;
      // Only a swipe away from its starting edge counts: right edge → leftwards, left edge → rightwards.
      if ((s.side === "right") !== (dx < 0)) return;
      const next = order[index + (dx < 0 ? 1 : -1)];
      if (next) router.push(next);
    }

    function onCancel() {
      start = null;
    }

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, [index, key, router]);
}

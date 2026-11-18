"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { guestTabs, type GuestTab } from "./TabBar";

/** Movement (px) before the gesture picks an axis; fraction of the width that commits a swipe. */
const AXIS_LOCK = 10;
const COMMIT_FRACTION = 0.3;
/** A quick flick (px/ms) commits even when short, from this distance (px) on. */
const FLICK_SPEED = 0.5;
const FLICK_MIN_DX = 40;
/** Pull past the first / last tab moves at this fraction of the finger. */
const EDGE_RESISTANCE = 0.25;
const SLIDE_MS = 220;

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

type Gesture = {
  x: number;
  y: number;
  lastX: number;
  lastT: number;
  speed: number;
  axis: "x" | "y" | null;
};

/**
 * Finger-following swipe between the guest tabs (Home, Missioni, Malus, Classifica). The page
 * follows the finger and a panel with the neighbouring tab's icon and name slides in beside it;
 * on release past ~30% of the width (or a quick flick) the swipe completes and the tab opens,
 * otherwise the page springs back. Works from anywhere on the screen, edges included.
 * Sub-pages (e.g. a mission's detail) are left alone.
 */
export function SwipeTabs({ leaderboardLocked, children }: { leaderboardLocked: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const tabs = guestTabs(leaderboardLocked);
  const hrefs = tabs.map((t) => t.href).join("|");
  const index = tabs.findIndex((t) => t.href === pathname);
  const prev: GuestTab | undefined = index > 0 ? tabs[index - 1] : undefined;
  const next: GuestTab | undefined = index >= 0 ? tabs[index + 1] : undefined;

  const wrapRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [panelTop, setPanelTop] = useState(0);

  // A new tab is on screen: drop the swipe offset at once (no slide back).
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOffset(0);
    setAnimate(false);
  }

  useEffect(() => {
    if (index < 0) return;
    const order = hrefs.split("|");
    const hasPrev = index > 0;
    const hasNext = index < order.length - 1;
    let g: Gesture | null = null;
    let leaving = false;

    function onStart(e: TouchEvent) {
      if (leaving || e.touches.length !== 1 || swipeBlocked(e.target)) {
        g = null;
        return;
      }
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, lastX: t.clientX, lastT: e.timeStamp, speed: 0, axis: null };
    }

    function onMove(e: TouchEvent) {
      if (!g) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.axis) {
        if (Math.abs(dx) < AXIS_LOCK && Math.abs(dy) < AXIS_LOCK) return;
        g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (g.axis === "y") {
          g = null;
          return;
        }
        const top = wrapRef.current?.getBoundingClientRect().top ?? 0;
        setPanelTop(Math.max(0, top));
        setAnimate(false);
      }
      // Horizontal drag: the page moves, not the scroll.
      e.preventDefault();
      const dt = e.timeStamp - g.lastT;
      if (dt > 0) g.speed = (t.clientX - g.lastX) / dt;
      g.lastX = t.clientX;
      g.lastT = e.timeStamp;
      const blocked = (dx < 0 && !hasNext) || (dx > 0 && !hasPrev);
      setOffset(blocked ? dx * EDGE_RESISTANCE : dx);
    }

    function onEnd(e: TouchEvent) {
      const s = g;
      g = null;
      if (!s || s.axis !== "x") return;
      const dx = e.changedTouches[0].clientX - s.x;
      const width = window.innerWidth;
      const target = dx < 0 ? (hasNext ? order[index + 1] : null) : hasPrev ? order[index - 1] : null;
      const commit =
        target !== null &&
        (Math.abs(dx) > width * COMMIT_FRACTION ||
          (Math.abs(dx) > FLICK_MIN_DX && Math.sign(s.speed) === Math.sign(dx) && Math.abs(s.speed) > FLICK_SPEED));
      setAnimate(true);
      if (commit && target) {
        leaving = true;
        setOffset(dx < 0 ? -width : width);
        window.setTimeout(() => router.push(target), SLIDE_MS);
      } else {
        setOffset(0);
      }
    }

    function onCancel() {
      if (g?.axis === "x") {
        setAnimate(true);
        setOffset(0);
      }
      g = null;
    }

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, [index, hrefs, router]);

  const transition = animate ? `transform ${SLIDE_MS}ms ease-out` : "none";
  const neighbour = offset < 0 ? next : offset > 0 ? prev : undefined;

  return (
    <div ref={wrapRef} className="flex flex-1 flex-col [overflow-x:clip]">
      <div
        className="flex flex-1 flex-col"
        style={{ transform: offset ? `translateX(${offset}px)` : undefined, transition }}
      >
        {children}
      </div>
      {neighbour && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 border-vv-violet/40 bg-vv-bg text-vv-lilac ${
            offset < 0 ? "border-l" : "border-r"
          }`}
          style={{
            top: panelTop,
            transform: `translateX(${offset < 0 ? `calc(100% + ${offset}px)` : `calc(-100% + ${offset}px)`})`,
            transition,
          }}
        >
          {/* Centred in the part of the panel already on screen, so the name shows from the start. */}
          <div
            className="absolute top-1/2 flex flex-col items-center gap-2 whitespace-nowrap"
            style={{
              [offset < 0 ? "left" : "right"]: `max(48px, min(${Math.abs(offset) / 2}px, 50%))`,
              transform: `translate(${offset < 0 ? "-50%" : "50%"}, -50%)`,
              transition: animate ? `left ${SLIDE_MS}ms ease-out, right ${SLIDE_MS}ms ease-out` : "none",
            }}
          >
            <span className="flex h-10 items-center text-[34px] [&_svg]:h-9 [&_svg]:w-9">{neighbour.icon}</span>
            <span className="vv-label text-[13px]">{neighbour.label.toUpperCase()}</span>
          </div>
        </div>
      )}
    </div>
  );
}

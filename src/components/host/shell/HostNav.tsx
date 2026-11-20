"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  IconArchive,
  IconCalendar,
  IconCamera,
  IconCheckSquare,
  IconClose,
  IconGear,
  IconGrid,
  IconGroup,
  IconInfo,
  IconLayers,
  IconMenu,
  IconMusic,
  IconPlusMinus,
  IconQr,
  IconTarget,
  IconTrophy,
  type IconProps,
} from "@/components/vv/icons";
import { NAV_GROUPS, isActive, type IconName } from "./nav-items";

const ICONS: Record<IconName, (props: IconProps) => ReactNode> = {
  dashboard: IconGrid,
  phases: IconLayers,
  review: IconCheckSquare,
  points: IconPlusMinus,
  trophy: IconTrophy,
  people: IconGroup,
  target: IconTarget,
  calendar: IconCalendar,
  info: IconInfo,
  qr: IconQr,
  camera: IconCamera,
  music: IconMusic,
  archive: IconArchive,
  gear: IconGear,
};

const NAV_ID = "host-nav";

function Logo() {
  return (
    <span className="flex items-baseline gap-2">
      <span className="vv-logo text-xl">VV18</span>
      <span className="text-sm text-vv-text2">Host</span>
    </span>
  );
}

/**
 * Host navigation: a fixed left column from `lg` up; below it a top bar whose menu button opens
 * the same column as a drawer. Rendered once, so the review badge (a server query) runs once.
 * Hidden on the projector screen and in print.
 */
export function HostNav({ reviewBadge, logout }: { reviewBadge: ReactNode; logout: ReactNode }) {
  const pathname = usePathname();
  const projector = useSearchParams().get("proiettore") === "1";
  // The drawer remembers the path it was opened on: any navigation closes it, with no effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      menuButton.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (projector) return null;

  return (
    <>
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-vv-card2 bg-vv-card px-4 lg:hidden print:hidden">
        <Logo />
        <button
          ref={menuButton}
          type="button"
          aria-expanded={open}
          aria-controls={NAV_ID}
          aria-label={open ? "Chiudi menu" : "Apri menu"}
          onClick={() => setOpenOn(open ? null : pathname)}
          className="flex size-10 items-center justify-center rounded-lg text-vv-text2 transition-colors duration-150 hover:text-vv-text focus-visible:outline-2 focus-visible:outline-vv-lilac"
        >
          {open ? <IconClose size={22} /> : <IconMenu size={22} />}
        </button>
      </header>

      {open && (
        // Outside click: the backdrop covers everything but the drawer and the top bar.
        <div aria-hidden="true" onClick={() => setOpenOn(null)} className="fixed inset-0 z-30 bg-vv-bg/70 lg:hidden print:hidden" />
      )}

      <aside
        id={NAV_ID}
        className={`${open ? "flex" : "hidden"} fixed inset-y-0 left-0 z-40 w-60 flex-col border-r border-vv-card2 bg-vv-card lg:flex print:hidden`}
      >
        <div className="flex h-14 shrink-0 items-center px-5 lg:h-16">
          <Logo />
        </div>
        <nav aria-label="Host" className="flex-1 overflow-y-auto px-3 pb-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="mt-4 first:mt-1">
              <p className="px-3 pb-1 font-vv-mono text-[11px] uppercase tracking-[2px] text-vv-text2/70">
                {group.title}
              </p>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const active = isActive(item.href, pathname);
                  const Icon = ICONS[item.icon];
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpenOn(null)}
                        className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-vv-lilac ${
                          active
                            ? "bg-vv-card2 text-vv-text before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-vv-violet"
                            : "text-vv-text2 hover:text-vv-text"
                        }`}
                      >
                        <Icon size={18} />
                        <span className="flex-1">{item.label}</span>
                        {item.href === "/host/review" && reviewBadge}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-vv-card2 p-3">{logout}</div>
      </aside>
    </>
  );
}

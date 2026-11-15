"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/accesso", label: "QR" },
  { href: "/accesso/presenti", label: "Presenti" },
];

/** Fixed bottom navigation of the driver account: QR / Presenti. */
export function AccessTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Sezioni"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#2c1f3d] bg-[#120b1c] pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex h-14 w-full max-w-sm">
        {TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href} className="flex flex-1">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-1 items-center justify-center text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-vv-lilac ${
                  active ? "text-vv-violet" : "text-vv-text2 hover:text-vv-lilac"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

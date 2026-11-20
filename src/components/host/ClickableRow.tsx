"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

const INTERACTIVE = "button, a, input, select, textarea, label, summary, [role='button']";

/** Table row that opens `href` on click, unless the click comes from an interactive control inside it. */
export function ClickableRow({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <tr
      className={`${className ?? ""} cursor-pointer hover:bg-vv-card2`}
      onClick={(e) => {
        if (e.defaultPrevented) return;
        if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
        if (window.getSelection()?.toString()) return;
        router.push(href);
      }}
    >
      {children}
    </tr>
  );
}

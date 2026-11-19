import Link from "next/link";
import type { ReactNode } from "react";
import type { IconProps } from "@/components/vv/icons";

type Tone = "default" | "warn" | "ok";

// Literal class names: Tailwind only generates classes it finds verbatim in the source.
const ICON_TONE: Record<Tone, string> = {
  default: "text-vv-lilac",
  warn: "text-vv-warn",
  ok: "text-vv-ok",
};
const BORDER_TONE: Record<Tone, string> = {
  default: "",
  warn: "border-vv-warn/50",
  ok: "",
};

/** Dashboard tile: thin-line icon + small uppercase title, optional "Apri" link to the section. */
export function Card({
  icon: Icon,
  title,
  href,
  tone = "default",
  unavailable = false,
  className = "",
  children,
}: {
  icon: (props: IconProps) => ReactNode;
  title: string;
  href?: string;
  tone?: Tone;
  /** The section's queries failed: show a muted notice instead of misleading numbers. */
  unavailable?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const t = unavailable ? "default" : tone;
  return (
    <section className={`vv-card flex flex-col gap-3 rounded-2xl p-4 ${BORDER_TONE[t]} ${className}`}>
      <header className="flex items-center gap-2">
        <span className={ICON_TONE[t]}>
          <Icon size={18} />
        </span>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-vv-text2">{title}</h2>
        {href && (
          <Link
            href={href}
            className="ml-auto rounded-md px-1.5 py-0.5 text-xs text-vv-lilac transition-colors duration-150 hover:text-vv-text focus-visible:outline-2 focus-visible:outline-vv-lilac"
          >
            Apri <span aria-hidden="true">›</span>
          </Link>
        )}
      </header>
      {unavailable ? <p className="text-sm text-vv-text2">Dati non disponibili</p> : children}
    </section>
  );
}

/** Big headline number with an optional muted suffix ("/ 40"). */
export function BigValue({
  value,
  suffix,
  className = "text-vv-text",
}: {
  value: ReactNode;
  suffix?: ReactNode;
  className?: string;
}) {
  return (
    <p className="font-display leading-none">
      <span className={`text-3xl font-bold tabular-nums ${className}`}>{value}</span>
      {suffix != null && <span className="ml-1 text-lg text-vv-text2 tabular-nums">{suffix}</span>}
    </p>
  );
}

/** Thin progress bar, 0–100. */
export function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-1.5 w-full overflow-hidden rounded-full bg-vv-card2"
    >
      <div className="h-full rounded-full bg-vv-violet" style={{ width: `${value}%` }} />
    </div>
  );
}

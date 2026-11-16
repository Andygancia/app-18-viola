import type { ReactNode } from "react";

/** White host card with a title; `actions` is a slot for host controls (added later). */
export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
      {actions ? <div className="border-t border-zinc-200 pt-3">{actions}</div> : null}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-zinc-600">{children}</p>;
}

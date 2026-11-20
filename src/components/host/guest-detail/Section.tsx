import type { ReactNode } from "react";

/** Host card with a title; `actions` is a slot for host controls (added later). */
export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="hv-card space-y-3">
      <h2 className="hv-section-title">{title}</h2>
      {children}
      {actions ? <div className="border-t border-vv-card2 pt-3">{actions}</div> : null}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-vv-text2">{children}</p>;
}

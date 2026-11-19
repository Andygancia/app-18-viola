import { IconLayers } from "@/components/vv/icons";
import { PHASE_STEPS } from "@/lib/host/dashboard-view";
import type { Phase } from "@/lib/types";
import { Card } from "./Card";

/** The three evening phases in a row, the current one highlighted. Changing phase stays in Fasi. */
export function PhaseCard({ phase, unavailable }: { phase: Phase; unavailable: boolean }) {
  const current = PHASE_STEPS.findIndex((s) => s.phase === phase);
  return (
    <Card icon={IconLayers} title="Fase della serata" href="/host/phases" unavailable={unavailable}>
      <p className="font-display text-3xl font-bold leading-none text-vv-text">
        {PHASE_STEPS[current]?.label ?? phase}
      </p>
      <ol className="flex items-center gap-1.5">
        {PHASE_STEPS.map((s, i) => {
          const state = i < current ? "done" : i === current ? "current" : "next";
          return (
            <li key={s.phase} className="flex flex-1 flex-col gap-1.5" aria-current={state === "current" ? "step" : undefined}>
              <span
                className={`h-1 rounded-full ${
                  state === "current" ? "bg-vv-violet" : state === "done" ? "bg-vv-lilac/40" : "bg-vv-card2"
                }`}
              />
              <span
                className={`text-xs ${
                  state === "current" ? "font-semibold text-vv-text" : "text-vv-text2"
                }`}
              >
                {s.label}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

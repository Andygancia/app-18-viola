import Link from "next/link";
import { IconClock, IconTarget } from "@/components/vv/icons";
import { minutesUntil, type DashboardData } from "@/lib/host/dashboard";
import { romeHHmm, untilLabel } from "@/lib/host/dashboard-view";
import { BigValue, Card } from "./Card";

/** Plan progress, the next planned mission, missions stuck in waiting, recent proofs. */
export function PlanCard({
  plan,
  now,
  unavailable,
}: {
  plan: DashboardData["plan"];
  now: Date;
  unavailable: boolean;
}) {
  return (
    <Card
      icon={IconTarget}
      title="Missioni"
      href="/host/plan"
      tone={plan.waiting > 0 ? "warn" : "default"}
      unavailable={unavailable}
    >
      <div className="flex items-baseline justify-between gap-3">
        <BigValue value={plan.released} suffix={`/ ${plan.total}`} />
        <span className="text-xs text-vv-text2">lanciate</span>
      </div>
      {plan.next ? (
        <div className="flex items-start gap-2 rounded-xl bg-vv-card2 px-3 py-2">
          <IconClock size={16} className="mt-0.5 shrink-0 text-vv-lilac" />
          <div className="min-w-0">
            <p className="truncate text-sm text-vv-text">{plan.next.title}</p>
            <p className="text-xs text-vv-text2">
              <span className="font-vv-mono tabular-nums">{romeHHmm(plan.next.plannedAt)}</span>
              {" · "}
              {untilLabel(minutesUntil(plan.next.plannedAt, now))}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-vv-text2">{plan.waiting > 0 ? "Nessuna prossima missione" : "Nessuna missione in programma."}</p>
      )}
      {plan.waiting > 0 && (
        <Link
          href="/host/plan"
          className="rounded-md text-sm text-vv-warn transition-opacity duration-150 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-vv-lilac"
        >
          {plan.waiting === 1 ? "1 missione in attesa" : `${plan.waiting} missioni in attesa`}
        </Link>
      )}
      <p className="text-xs text-vv-text2">
        Prove negli ultimi 15 min: <span className="tabular-nums text-vv-text">{plan.recentProofs}</span>
      </p>
    </Card>
  );
}

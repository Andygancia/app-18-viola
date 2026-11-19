import { Suspense } from "react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { BigValue, Card } from "@/components/host/dashboard/Card";
import { GuestsCard } from "@/components/host/dashboard/GuestsCard";
import { LoadCard } from "@/components/host/dashboard/LoadCard";
import { PhaseCard } from "@/components/host/dashboard/PhaseCard";
import { PlanCard } from "@/components/host/dashboard/PlanCard";
import { IconBus, IconCheckSquare, IconMusic, IconPulse, IconTrophy } from "@/components/vv/icons";
import { requireHost } from "@/lib/auth/require-host";
import { loadDashboard } from "@/lib/host/dashboard";
import { romeHHmm, SHUTTLE_LABEL } from "@/lib/host/dashboard-view";
import { createAdminClient } from "@/lib/supabase/admin";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-vv-text2">{label}</dt>
      <dd className="font-display text-2xl font-bold tabular-nums text-vv-text">{value}</dd>
    </div>
  );
}

async function DashboardContent() {
  const { supabase } = await requireHost();
  const admin = createAdminClient();
  // One clock for the whole render: loader and "tra N min" agree.
  const now = new Date();
  const d = await loadDashboard(supabase, admin, now);
  const failed = new Set(d.failed);
  const toReview = d.review.proofs + d.review.contested;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <PhaseCard phase={d.phase} unavailable={failed.has("phase")} />
      <GuestsCard guests={d.guests} unavailable={failed.has("guests")} />

      <Card
        icon={IconCheckSquare}
        title="Da revisionare"
        href="/host/review"
        tone={toReview > 0 ? "warn" : "ok"}
        unavailable={failed.has("review")}
      >
        <BigValue value={toReview} className={toReview > 0 ? "text-vv-warn" : "text-vv-ok"} />
        <dl className="grid grid-cols-2 gap-3">
          <Stat label="Prove in attesa" value={d.review.proofs} />
          <Stat label="Malus contestati" value={d.review.contested} />
        </dl>
      </Card>

      <PlanCard plan={d.plan} now={now} unavailable={failed.has("plan")} />

      <Card icon={IconTrophy} title="Classifica" href="/host/leaderboard" unavailable={failed.has("top3")}>
        {d.top3.length > 0 ? (
          <ol className="flex flex-col gap-2">
            {d.top3.map((r, i) => (
              <li key={`${i}-${r.name}`} className="flex items-center gap-3 text-sm">
                <span className={`w-5 font-display font-bold ${i === 0 ? "text-vv-violet" : "text-vv-text2"}`}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-vv-text">{r.name}</span>
                <span className="font-vv-mono tabular-nums text-vv-lilac">{r.points} pt</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-vv-text2">Ancora nessun punto.</p>
        )}
      </Card>

      {/* Mode and return time come from event_settings, loaded under "phase". */}
      <Card
        icon={IconBus}
        title="Navetta"
        href="/host/guests"
        unavailable={failed.has("shuttle") || failed.has("phase")}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-display text-2xl font-bold text-vv-text">{SHUTTLE_LABEL[d.shuttle.trip]}</p>
          <p className="text-xs text-vv-text2">
            Orario ritorno{" "}
            <span className="font-vv-mono tabular-nums text-vv-text">
              {d.shuttle.returnAt ? romeHHmm(d.shuttle.returnAt) : "non impostato"}
            </span>
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-3">
          <Stat label="Andata" value={d.shuttle.out} />
          <Stat label="Ritorno" value={d.shuttle.back} />
          <Stat label="Saliti" value={d.shuttle.boarded} />
        </dl>
      </Card>

      <Card icon={IconMusic} title="Canzoni" href="/host/songs" unavailable={failed.has("songs")}>
        <dl className="grid grid-cols-2 gap-3">
          <Stat label="In coda" value={d.songs.queued} />
          <Stat label="Suonate" value={d.songs.played} />
        </dl>
      </Card>

      <Card icon={IconPulse} title="Carico" className="sm:col-span-2">
        <LoadCard />
      </Card>
    </div>
  );
}

export default function HostDashboardPage() {
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-vv-text">Dashboard</h1>
      <AutoRefresh seconds={30} pauseWhenHidden />
      <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { PhaseActions } from "@/components/host/PhaseActions";
import { ToggleButton } from "@/components/host/ToggleButton";
import { phaseStatus, type PhaseStatus } from "@/lib/phases";
import { windowHasPassed } from "@/lib/plan/manage";
import type { Phase } from "@/lib/types";
import { updateSettings } from "../actions";

async function setLeaderboardVisible(next: boolean): Promise<void> {
  "use server";
  await updateSettings({ leaderboardVisible: next });
}

async function count(q: PromiseLike<{ count: number | null }>): Promise<number> {
  return (await q).count ?? 0;
}

const BADGE: Record<PhaseStatus, { text: string; cls: string }> = {
  done: { text: "Completata", cls: "hv-badge-ok" },
  current: { text: "In corso", cls: "hv-badge-accent" },
  upcoming: { text: "Da iniziare", cls: "hv-badge-muted" },
};

function Step({
  n,
  title,
  status,
  children,
}: {
  n: number;
  title: string;
  status: PhaseStatus;
  children: React.ReactNode;
}) {
  const badge = BADGE[status];
  return (
    <section
      className={`hv-card flex flex-col gap-3 ${status === "current" ? "!border-vv-violet" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="hv-section-title">
          {n}. {title}
        </h2>
        <span className={`hv-badge ${badge.cls}`}>{badge.text}</span>
      </div>
      {children}
    </section>
  );
}

function Stats({ items }: { items: [string, number | string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {items.map(([label, value]) => (
        <div key={label} className="hv-card-inner">
          <dt className="text-xs text-vv-text2">{label}</dt>
          <dd className="text-xl font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

async function PhasesContent() {
  const { supabase } = await requireHost();
  const head = { count: "exact", head: true } as const;
  const [settings, guests, present, rules, songs, groups, assignments, pending, wavesReleased, wavesTotal] =
    await Promise.all([
      supabase.from("event_settings").select("phase, leaderboard_visible, plan_generated_at, plan_window_end").eq("id", 1).maybeSingle(),
      count(supabase.from("profiles").select("id", head).eq("is_host", false).eq("role", "guest")),
      count(supabase.from("profiles").select("id", head).eq("is_host", false).eq("role", "guest").not("checked_in_at", "is", null)),
      count(supabase.from("profiles").select("id", head).eq("is_host", false).eq("role", "guest").not("rules_accepted_at", "is", null)),
      count(supabase.from("song_requests").select("id", head)),
      count(supabase.from("groups").select("id", head)),
      count(supabase.from("assignments").select("id", head)),
      // Same filter as Revisione: orphaned proofs of deleted guests are not reviewable.
      count(supabase.from("submissions").select("id", head).eq("status", "pending").not("assignment_id", "is", null)),
      count(supabase.from("mission_plan").select("id", head).eq("status", "released")),
      count(supabase.from("mission_plan").select("id", head)),
    ]);
  if (!settings.data) return <p role="alert" className="text-vv-ko">Impostazioni non trovate.</p>;
  const phase = settings.data.phase as Phase;
  const visible = settings.data.leaderboard_visible as boolean;

  return (
    <>
      <h1 className="hv-page-title">Fasi della serata</h1>
      <p className="text-sm text-vv-text2">
        La serata passa da Arrivo a Missioni a Chiusura. I telefoni degli invitati si aggiornano da soli
        quando cambi fase.
      </p>

      <Step n={1} title="Arrivo" status={phaseStatus("arrival", phase)}>
        <p className="text-sm text-vv-text2">
          Gli invitati entrano con nome e PIN dal QR, leggono le regole e propongono le canzoni.
        </p>
        <Stats
          items={[
            ["Arrivati", `${present}/${guests}`],
            ["Regole lette", `${rules}/${guests}`],
            ["Canzoni proposte", songs],
          ]}
        />
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href="/host/guests" className="hv-link">Invitati</Link>
          <Link href="/host/qr" className="hv-link">QR code</Link>
          <Link href="/host/songs" className="hv-link">Canzoni</Link>
        </div>
      </Step>

      <Step n={2} title="Missioni" status={phaseStatus("missions", phase)}>
        <p className="text-sm text-vv-text2">
          Le missioni individuali, specifiche e di gruppo partono secondo il Piano della serata. Gli invitati
          inviano le prove e tu le approvi.
        </p>
        <Stats
          items={[
            ["Squadre", groups],
            ["Missioni assegnate", assignments],
            ["Prove da revisionare", pending],
            ["Missioni lanciate", `${wavesReleased}/${wavesTotal}`],
          ]}
        />
        {phase === "arrival" && !settings.data.plan_generated_at && (
          <p role="status" className="hv-note-warn">
            Non hai ancora generato il piano: verrà creato in automatico all&apos;avvio.
          </p>
        )}
        {phase === "arrival" && windowHasPassed(settings.data.plan_window_end as string | null) && (
          <p role="status" className="hv-note-warn">
            La fascia oraria è già passata: aggiornala prima di avviare le missioni.
          </p>
        )}
        {phase === "arrival" && (
          <PhaseActions
            actions={[
              {
                to: "missions",
                label: "Avvia le missioni",
                primary: true,
                confirm:
                  "Avviare le missioni? All'avvio le missioni partiranno secondo il Piano (le righe già scadute partono subito).",
              },
            ]}
          />
        )}
        {phase === "missions" && (
          <PhaseActions
            actions={[
              {
                to: "missions",
                label: "Aggiungi i nuovi e fai partire le missioni in ritardo",
                confirm:
                  "Aggiungere al Piano gli invitati che non ci sono ancora e far partire subito le missioni già scadute? Chi è già nel Piano non cambia.",
              },
            ]}
          />
        )}
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href="/host/review" className="hv-link">Revisione</Link>
          <Link href="/host/plan" className="hv-link">Piano</Link>
          <Link href="/host/missions" className="hv-link">Missioni</Link>
        </div>
      </Step>

      <Step n={3} title="Chiusura" status={phaseStatus("finished", phase)}>
        <p className="text-sm text-vv-text2">
          Chiudendo la serata gli invitati non possono più inviare prove. Poi sveli la classifica e salvi la
          serata nell&apos;archivio.
        </p>
        <div className="hv-card-inner flex items-center justify-between gap-3">
          <span className="text-sm">Classifica visibile agli invitati</span>
          <ToggleButton on={visible} labelOn="Visibile" labelOff="Nascosta" action={setLeaderboardVisible} />
        </div>
        {phase === "missions" && (
          <PhaseActions
            actions={[
              {
                to: "finished",
                label: "Chiudi la serata",
                primary: true,
                confirm: "Chiudere la serata? Gli invitati non potranno più inviare prove.",
              },
            ]}
          />
        )}
        {phase === "finished" && (
          <PhaseActions
            actions={[
              {
                to: "missions",
                label: "Riapri le missioni",
                confirm: "Riaprire le missioni? Gli invitati potranno di nuovo inviare prove.",
              },
            ]}
          />
        )}
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href="/host/leaderboard" className="hv-link">Classifica</Link>
          <Link href="/host/evenings" className="hv-link">Salva serata</Link>
        </div>
      </Step>
    </>
  );
}

export default function PhasesPage() {
  return (
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <PhasesContent />
    </Suspense>
  );
}

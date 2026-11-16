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
  done: { text: "Completata", cls: "bg-green-100 text-green-900" },
  current: { text: "In corso", cls: "bg-zinc-900 text-white" },
  upcoming: { text: "Da iniziare", cls: "bg-zinc-100 text-zinc-600" },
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
      className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 text-zinc-900 ${
        status === "current" ? "border-zinc-900 shadow-sm" : "border-zinc-200"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {n}. {title}
        </h2>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${badge.cls}`}>{badge.text}</span>
      </div>
      {children}
    </section>
  );
}

function Stats({ items }: { items: [string, number | string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-zinc-50 p-3">
          <dt className="text-xs text-zinc-600">{label}</dt>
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
  if (!settings.data) return <p role="alert" className="text-red-600">Impostazioni non trovate.</p>;
  const phase = settings.data.phase as Phase;
  const visible = settings.data.leaderboard_visible as boolean;

  return (
    <>
      <h1 className="text-2xl font-bold">Fasi della serata</h1>
      <p className="text-sm text-zinc-600">
        La serata passa da Arrivo a Missioni a Chiusura. I telefoni degli invitati si aggiornano da soli
        quando cambi fase.
      </p>

      <Step n={1} title="Arrivo" status={phaseStatus("arrival", phase)}>
        <p className="text-sm text-zinc-700">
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
          <Link href="/host/guests" className="underline">Invitati</Link>
          <Link href="/host/qr" className="underline">QR code</Link>
          <Link href="/host/songs" className="underline">Canzoni</Link>
        </div>
      </Step>

      <Step n={2} title="Missioni" status={phaseStatus("missions", phase)}>
        <p className="text-sm text-zinc-700">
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
          <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Non hai ancora generato il piano: verrà creato in automatico all&apos;avvio.
          </p>
        )}
        {phase === "arrival" && windowHasPassed(settings.data.plan_window_end as string | null) && (
          <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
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
          <Link href="/host/review" className="underline">Revisione prove</Link>
          <Link href="/host/plan" className="underline">Piano</Link>
          <Link href="/host/missions" className="underline">Missioni</Link>
        </div>
      </Step>

      <Step n={3} title="Chiusura" status={phaseStatus("finished", phase)}>
        <p className="text-sm text-zinc-700">
          Chiudendo la serata gli invitati non possono più inviare prove. Poi sveli la classifica e salvi la
          serata nell&apos;archivio.
        </p>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 p-3">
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
          <Link href="/host/leaderboard" className="underline">Classifica</Link>
          <Link href="/host/evenings" className="underline">Salva serata</Link>
        </div>
      </Step>
    </>
  );
}

export default function PhasesPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <PhasesContent />
    </Suspense>
  );
}

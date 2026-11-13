import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { PhaseControls } from "@/components/host/PhaseControls";
import { ResetEvening } from "@/components/host/ResetEvening";
import { SettingsForm } from "@/components/host/SettingsForm";

async function SettingsPageContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("event_settings")
    .select(
      "phase, individual_per_player, group_size, max_songs_per_guest, auto_approve, leaderboard_visible",
    )
    .eq("id", 1)
    .maybeSingle();
  if (!data) return <p role="alert" className="text-red-600">Impostazioni non trovate.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Impostazioni</h1>
      <PhaseControls phase={data.phase} />
      <SettingsForm settings={data} />
      <section className="flex flex-col gap-3 rounded-xl border border-red-200 bg-white p-3">
        <h2 className="font-semibold text-red-700">Zona pericolosa</h2>
        <p className="text-sm text-zinc-700">
          Prima di azzerare la serata,{" "}
          <Link href="/host/evenings" className="underline">
            Salva serata
          </Link>
          : l&apos;archivio conserva arrivi, punti e classifica.
        </p>
        <ResetEvening />
      </section>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <SettingsPageContent />
    </Suspense>
  );
}

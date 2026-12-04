import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { HostCodeForm } from "@/components/host/HostCodeForm";
import { ResetEvening } from "@/components/host/ResetEvening";
import { SettingsForm } from "@/components/host/SettingsForm";

async function SettingsPageContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("event_settings")
    .select(
      "phase, individual_per_player, group_size, max_songs_per_guest, leaderboard_visible",
    )
    .eq("id", 1)
    .maybeSingle();
  if (!data) return <p role="alert" className="text-vv-ko">Impostazioni non trovate.</p>;
  return (
    <>
      <h1 className="hv-page-title">Impostazioni</h1>
      <p className="hv-card text-sm text-vv-text2">
        Avvio delle missioni e chiusura della serata sono in{" "}
        <Link href="/host/phases" className="hv-link font-medium">
          Fasi
        </Link>
        .
      </p>
      <SettingsForm settings={data} />
      <HostCodeForm />
      <section className="hv-card flex flex-col gap-3 !border-vv-ko/40">
        <h2 className="hv-section-title text-vv-ko">Zona pericolosa</h2>
        <p className="text-sm text-vv-text2">
          Prima di azzerare la serata,{" "}
          <Link href="/host/evenings" className="hv-link">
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
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <SettingsPageContent />
    </Suspense>
  );
}

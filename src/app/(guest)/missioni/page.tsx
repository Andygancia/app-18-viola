import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import { MissionListVV } from "@/components/vv/MissionListVV";
import { flattenMissions } from "@/lib/missions/active";
import { parseFilter } from "@/lib/missions/filters";
import { loadMissions } from "@/lib/missions/load";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";

function ProfileError() {
  return (
    <p role="alert" className="vv-card text-vv-ko">
      Non riusciamo a trovare il tuo profilo.{" "}
      <Link href="/login" className="text-vv-lilac underline">
        Accedi di nuovo
      </Link>
    </p>
  );
}

async function MissioniContent({
  searchParams,
}: {
  searchParams: Promise<{ f?: string | string[] }>;
}) {
  await connection();
  const { f } = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return <ProfileError />;

  const [profileRes, settingsRes] = await Promise.all([
    supabase.from("profiles").select("nickname, role, is_host").eq("id", auth.user.id).maybeSingle(),
    supabase.from("event_settings").select("phase").eq("id", 1).maybeSingle(),
  ]);
  const profile = profileRes.data;
  const settings = settingsRes.data;
  if (!profile || !settings) return <ProfileError />;
  const isHost = !!profile.is_host;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");
  // First access: the nickname setup lives on Home.
  if (!isHost && !profile.nickname) redirect("/home");

  const phase = settings.phase as Phase;
  if (phase === "arrival") {
    return (
      <section className="vv-card px-4 py-[26px] text-center">
        <p className="vv-label">MISSIONI</p>
        <h1 className="mb-1.5 mt-2 font-display text-xl font-bold tracking-wide text-vv-text">
          NESSUN SEGNALE ATTIVO
        </h1>
        <p className="text-sm text-vv-text2">Le missioni arriveranno nel corso della serata.</p>
      </section>
    );
  }

  const missions = await loadMissions(supabase, auth.user.id);
  return (
    <MissionListVV
      missions={flattenMissions(missions)}
      filter={parseFilter(Array.isArray(f) ? f[0] : f)}
      phase={phase}
      serverNow={new Date().toISOString()}
      teamName={missions.teamName}
    />
  );
}

export default function MissioniPage({ searchParams }: PageProps<"/missioni">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 px-4 py-2">
      <Suspense fallback={<PageSkeleton variant="missioni" />}>
        <MissioniContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

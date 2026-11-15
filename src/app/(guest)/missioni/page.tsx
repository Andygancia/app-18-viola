import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import { MissionListVV } from "@/components/vv/MissionListVV";
import { flattenMissions } from "@/lib/missions/active";
import { parseFilter } from "@/lib/missions/filters";
import { getAuthUser, getEventSettings, getMyMissions, getMyProfile, getServerNow } from "@/lib/guest/request-data";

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
  // URL data plus private caches only (request-data.ts): the tab bar's prefetch carries this page.
  const { f } = await searchParams;
  const [user, settings] = await Promise.all([getAuthUser(), getEventSettings()]);
  if (!user) return <ProfileError />;

  // Missions depend only on the phase: they load alongside the profile (shared with the layout).
  const missionsP = settings && settings.phase !== "arrival" ? getMyMissions() : Promise.resolve(null);
  const profile = await getMyProfile();
  if (!profile || !settings) return <ProfileError />;
  const isHost = !!profile.is_host;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");
  // First access: the nickname setup lives on Home.
  if (!isHost && !profile.nickname) redirect("/home");

  const phase = settings.phase;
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

  const [missions, serverNow] = await Promise.all([missionsP, getServerNow()]);
  if (!missions) return <ProfileError />;
  return (
    <MissionListVV
      missions={flattenMissions(missions)}
      filter={parseFilter(Array.isArray(f) ? f[0] : f)}
      phase={phase}
      serverNow={serverNow}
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

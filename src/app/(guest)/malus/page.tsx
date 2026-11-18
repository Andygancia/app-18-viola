import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { MalusCatalog } from "@/components/guest/MalusCatalog";
import { MalusList } from "@/components/guest/MalusList";
import { MalusReportForm } from "@/components/guest/MalusReportForm";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import {
  getAuthUser,
  getEventSettings,
  getMalusTargets,
  getMalusTypes,
  getMyMalus,
  getMyMalusPenalties,
  getMyProfile,
} from "@/lib/guest/request-data";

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

async function MalusContent() {
  const [user, settings] = await Promise.all([getAuthUser(), getEventSettings()]);
  if (!user) return <ProfileError />;
  const typesP = getMalusTypes();
  const profile = await getMyProfile();
  if (!profile || !settings) return <ProfileError />;
  const isHost = !!profile.is_host;
  if (!isHost && profile.role === "access") redirect("/accesso");
  if (!isHost && !profile.nickname) redirect("/home");

  const open = settings.phase === "missions";
  const [types, targets, mine, penalties] = await Promise.all([
    typesP,
    isHost ? Promise.resolve([]) : getMalusTargets(),
    getMyMalus(),
    getMyMalusPenalties(),
  ]);

  return (
    <>
      <h1 className="sr-only">Malus</h1>
      <MalusCatalog types={types} />
      {isHost ? (
        <p className="vv-card text-sm text-vv-text2">
          Sei l&apos;host: gestisci i malus da{" "}
          <Link href="/host/punti" className="text-vv-lilac underline">
            Host · Assegna punti
          </Link>
          .
        </p>
      ) : (
        <MalusReportForm targets={targets} types={types} open={open} />
      )}
      <MalusList items={mine} penalties={penalties} canContest={open} />
    </>
  );
}

export default function MalusPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 px-4 py-2">
      <Suspense fallback={<PageSkeleton variant="missioni" />}>
        <MalusContent />
      </Suspense>
    </main>
  );
}

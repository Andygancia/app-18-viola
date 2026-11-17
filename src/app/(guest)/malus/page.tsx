import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MalusCatalog } from "@/components/guest/MalusCatalog";
import { MalusList } from "@/components/guest/MalusList";
import { MalusReportForm, type MalusTarget } from "@/components/guest/MalusReportForm";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import {
  getAuthUser,
  getEventSettings,
  getMalusTypes,
  getMyProfile,
  getSupabase,
} from "@/lib/guest/request-data";
import { myMalusCore } from "@/lib/malus/manage";
import { guestLabel } from "@/lib/profile/label";
import { signedAvatarUrls } from "@/lib/profile/signed-avatar";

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
  const supabase = await getSupabase();
  const [types, guestsRes, mine] = await Promise.all([
    typesP,
    supabase
      .from("profiles")
      .select("id, display_name, nickname, avatar_path")
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null)
      .neq("id", user.id)
      .order("display_name"),
    myMalusCore(supabase),
  ]);
  const guests = (guestsRes.data ?? []) as {
    id: string;
    display_name: string;
    nickname: string | null;
    avatar_path: string | null;
  }[];
  // signedAvatarUrls reads the clock (URL memo): opt into request-time rendering first.
  await connection();
  const urls = await signedAvatarUrls(
    supabase,
    guests.flatMap((g) => (g.avatar_path ? [g.avatar_path] : [])),
  );
  const targets: MalusTarget[] = guests.map((g) => ({
    id: g.id,
    label: guestLabel(g.display_name, g.nickname),
    avatarUrl: g.avatar_path ? (urls.get(g.avatar_path) ?? null) : null,
  }));

  return (
    <>
      <h1 className="sr-only">Malus</h1>
      <MalusCatalog types={types} />
      <MalusReportForm targets={targets} types={types} open={open} />
      <MalusList items={mine} canContest={open} />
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

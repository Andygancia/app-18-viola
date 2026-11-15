import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { MissionDetail } from "@/components/vv/MissionDetail";
import { loadMission } from "@/lib/missions/load";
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

/** Positive integer ids only ("7", not "07", "7a" or "-1"). */
function parseId(raw: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

async function MissionContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) notFound();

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
  if (phase === "arrival") redirect("/missioni");

  // Only the guest's own or own-team missions; anything else is "not found", hosts included.
  const mission = await loadMission(supabase, auth.user.id, id);
  if (!mission) notFound();

  const photoPath = mission.card.myPhotoPath;
  const photoUrl = photoPath
    ? ((await supabase.storage.from("proofs").createSignedUrl(photoPath, 3600)).data?.signedUrl ?? null)
    : null;

  return (
    <MissionDetail
      card={mission.card}
      teamName={mission.teamName}
      teammates={mission.teammates}
      serverNow={new Date().toISOString()}
      photoUrl={photoUrl}
      closed={phase === "finished"}
    />
  );
}

/**
 * No Suspense of its own: the guest layout's Suspense already covers this dynamic content, and a
 * notFound() thrown inside a page-level boundary left its fallback on screen on a full page load
 * instead of showing not-found.tsx.
 */
export default function MissionPage({ params }: PageProps<"/missioni/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 px-4 py-2">
      <MissionContent params={params} />
    </main>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadGuestDetail } from "@/lib/guests/detail";
import {
  MissionsSection,
  PhotosSection,
  PointsSection,
  ProfileSection,
  ShuttleSection,
  SongsSection,
  TeamSection,
} from "@/components/host/guest-detail/Sections";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function GuestDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { supabase } = await requireHost();
  const detail = await loadGuestDetail(createAdminClient(), supabase, id);
  if (!detail) notFound();
  const now = new Date();
  return (
    <>
      <Link href="/host/guests" className="text-sm text-zinc-700 underline">
        ← Invitati
      </Link>
      <ProfileSection d={detail} />
      <PointsSection d={detail} />
      <TeamSection d={detail} />
      <MissionsSection d={detail} now={now} />
      <PhotosSection d={detail} />
      <ShuttleSection d={detail} />
      <SongsSection d={detail} />
    </>
  );
}

export default function GuestDetailPage({ params }: PageProps<"/host/guests/[id]">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <GuestDetailContent params={params} />
    </Suspense>
  );
}

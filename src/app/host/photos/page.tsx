import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { PhotoGallery, type GalleryPhoto } from "@/components/host/PhotoGallery";
import { photoFileNames } from "@/lib/zip";
import { duelBadge, type DuelOutcome } from "@/lib/missions/duel";

type One<T> = T | T[] | null;
function profileLabel(p: { display_name: string; nickname: string | null } | null, fallback: string): string {
  return p ? guestLabel(p.display_name, p.nickname) : fallback;
}

function one<T>(v: One<T>): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

type Row = {
  id: string;
  status: GalleryPhoto["status"];
  photo_path: string;
  // Saved when the guest was deleted (migration 0015); the joined data may then be gone.
  mission_title: string | null;
  author_label: string | null;
  assignments: One<{
    id: number;
    duel_id: number | null;
    group_id: number | null;
    missions: One<{ title: string | null }>;
    profiles: One<{ display_name: string; nickname: string | null }>;
    groups: One<{ name: string | null }>;
  }>;
};

async function PhotosContent({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const { supabase } = await requireHost();
  const params = await searchParams;
  const onlyApproved = params.filter === "approved";

  let query = supabase
    .from("submissions")
    .select(
      "id, status, photo_path, mission_title, author_label, assignments(id, duel_id, group_id, missions(title), profiles(display_name, nickname), groups(name))",
    )
    .not("photo_path", "is", null)
    .order("created_at", { ascending: false });
  query = onlyApproved ? query.eq("status", "approved") : query.neq("status", "rejected");
  const { data } = await query;
  const rows = (data ?? []) as unknown as Row[];

  // One duel_status call, only when a listed proof belongs to a duel; a failure just hides the badges.
  const outcomes = new Map<number, DuelOutcome>();
  if (rows.some((r) => one(r.assignments)?.duel_id != null)) {
    const { data: duels, error: dErr } = await supabase.rpc("duel_status");
    if (dErr) console.error("duel_status failed", dErr);
    for (const d of (duels ?? []) as { assignment_id: number; outcome: DuelOutcome }[]) {
      outcomes.set(d.assignment_id, d.outcome);
    }
  }

  const urls = new Map<string, string>();
  if (rows.length) {
    // 2 hours: enough to browse and download everything from this page.
    const { data: signed } = await supabase.storage
      .from("proofs")
      .createSignedUrls(rows.map((r) => r.photo_path), 7200);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  // Embeds are left joins: proofs of deleted guests (no assignment or profile) are listed too.
  const described = rows.map((r) => {
    const a = one(r.assignments);
    const mission = one(a?.missions ?? null)?.title ?? r.mission_title ?? "Missione";
    const who = a?.group_id
      ? (one(a.groups)?.name ?? `Squadra ${a.group_id}`)
      : profileLabel(one(a?.profiles ?? null), r.author_label ?? "Invitato");
    const outcome = a?.duel_id != null ? outcomes.get(a.id) : undefined;
    return { r, mission, who, duel: outcome ? duelBadge(outcome) : undefined };
  });
  const names = photoFileNames(described.map(({ mission, who }) => ({ mission, who })));
  const photos: GalleryPhoto[] = described
    .map(({ r, mission, who, duel }, i) => ({
      id: r.id,
      url: urls.get(r.photo_path) ?? "",
      fileName: names[i],
      mission,
      who,
      status: r.status,
      duel,
    }))
    .filter((p) => p.url);

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1.5 ${active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"}`;

  return (
    <>
      <h1 className="text-2xl font-bold">Foto ({photos.length})</h1>
      <p className="text-sm text-zinc-600">
        Le foto inviate come prova delle missioni (le rifiutate sono escluse). Tocca una foto per aprirla a
        grandezza piena.
      </p>
      <div className="flex gap-2 text-sm">
        <Link href="/host/photos" className={chip(!onlyApproved)}>
          Tutte
        </Link>
        <Link href="/host/photos?filter=approved" className={chip(onlyApproved)}>
          Solo approvate
        </Link>
      </div>
      <PhotoGallery photos={photos} zipName={onlyApproved ? "foto-festa-approvate.zip" : "foto-festa.zip"} />
    </>
  );
}

export default function PhotosPage({ searchParams }: PageProps<"/host/photos">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <PhotosContent searchParams={searchParams} />
    </Suspense>
  );
}

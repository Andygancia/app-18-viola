import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { PhotoGallery, type GalleryPhoto } from "@/components/host/PhotoGallery";
import { loadProofPhotos } from "@/lib/photos/proofs";
import { photoFileNames } from "@/lib/zip";

async function PhotosContent({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const { supabase } = await requireHost();
  const params = await searchParams;
  const onlyApproved = params.filter === "approved";

  const described = await loadProofPhotos(supabase, onlyApproved ? "approved" : "visible");

  const urls = new Map<string, string>();
  if (described.length) {
    // 2 hours: enough to browse and download everything from this page.
    const { data: signed } = await supabase.storage
      .from("proofs")
      .createSignedUrls(described.map((p) => p.photoPath), 7200);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  const names = photoFileNames(described.map(({ mission, who }) => ({ mission, who })));
  const photos: GalleryPhoto[] = described
    .map((p, i) => ({
      id: p.id,
      url: urls.get(p.photoPath) ?? "",
      fileName: names[i],
      mission: p.mission,
      who: p.who,
      status: p.status,
      duel: p.duel,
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

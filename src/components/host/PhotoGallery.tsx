"use client";

import { useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { deleteProof } from "@/app/host/actions";
import { buildZip } from "@/lib/zip";

export type GalleryPhoto = {
  id: string;
  url: string;
  fileName: string;
  mission: string;
  who: string;
  duel?: string;
  status: "pending" | "approved" | "rejected";
};

const STATUS: Record<GalleryPhoto["status"], string> = {
  pending: "da revisionare",
  approved: "approvata",
  rejected: "rifiutata",
};

function saveBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

async function fetchPhoto(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export function PhotoGallery({
  photos: initial,
  zipName,
  allowDelete = true,
}: {
  photos: GalleryPhoto[];
  zipName: string;
  /** Off for an archived evening: its photos are copies, not live proofs. */
  allowDelete?: boolean;
}) {
  const router = useRouter();
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const photos = initial.filter((p) => !removed.has(p.id));
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function downloadOne(p: GalleryPhoto) {
    setError(null);
    try {
      saveBlob(new Blob([(await fetchPhoto(p.url)) as BlobPart], { type: "image/jpeg" }), p.fileName);
    } catch {
      setError("Download non riuscito. Controlla la connessione e riprova.");
    }
  }

  async function remove(p: GalleryPhoto) {
    if (
      !confirm(
        `Eliminare la foto di "${p.mission}" (${p.who})?\n\nLa missione torna da fare e i suoi punti vengono tolti. Se il tempo non è scaduto potrà essere rifatta con una nuova foto. La foto viene cancellata definitivamente.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await deleteProof(p.id);
      setRemoved((prev) => new Set(prev).add(p.id));
      if (!res.ok) setError("Questa foto era già stata eliminata.");
      router.refresh();
    } catch (e) {
      unstable_rethrow(e);
      setError("Eliminazione non riuscita. Controlla la connessione e riprova.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadAll() {
    setBusy(true);
    setError(null);
    const files: { name: string; data: Uint8Array }[] = [];
    let failed = 0;
    for (let i = 0; i < photos.length; i++) {
      setProgress(`Scarico ${i + 1} di ${photos.length}…`);
      try {
        files.push({ name: photos[i].fileName, data: await fetchPhoto(photos[i].url) });
      } catch {
        failed++;
      }
    }
    if (files.length > 0) {
      setProgress("Preparo il file zip…");
      saveBlob(new Blob([buildZip(files) as BlobPart], { type: "application/zip" }), zipName);
    }
    setProgress(null);
    if (failed > 0) setError(`${failed} foto non scaricate. Riprova più tardi.`);
    setBusy(false);
  }

  if (photos.length === 0) return <p className="text-vv-text2">Nessuna foto per ora.</p>;

  return (
    <>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={downloadAll}
          disabled={busy}
          className="hv-btn min-h-11"
        >
          Scarica tutte ({photos.length}) in un file zip
        </button>
        {progress && <p role="status" className="text-sm text-vv-text2">{progress}</p>}
        {error && <p role="alert" className="text-sm text-vv-ko">{error}</p>}
      </div>
      <ul className="grid grid-cols-2 gap-3">
        {photos.map((p) => (
          <li key={p.id} className="hv-card flex flex-col overflow-hidden p-0">
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="block aspect-square bg-vv-bg">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed Supabase URLs, no Next image optimisation */}
              <img src={p.url} alt={`${p.mission} - ${p.who}`} loading="lazy" className="h-full w-full object-cover" />
            </a>
            <div className="flex flex-1 flex-col gap-1 p-2">
              <p className="line-clamp-2 text-sm font-medium">{p.mission}</p>
              {p.duel && (
                <span className="hv-badge hv-badge-muted self-start">
                  {p.duel}
                </span>
              )}
              <p className="text-xs text-vv-text2">
                {p.who} · {STATUS[p.status]}
              </p>
              <div className="mt-auto flex gap-2">
                <button
                  type="button"
                  onClick={() => downloadOne(p)}
                  disabled={busy}
                  className="hv-btn-quiet hv-btn-sm min-h-9 flex-1"
                >
                  Scarica
                </button>
                {allowDelete && (
                  <button
                    type="button"
                    onClick={() => remove(p)}
                    disabled={busy}
                    aria-label={`Elimina la foto di ${p.mission} (${p.who})`}
                    title="Elimina foto"
                    className="hv-btn-danger hv-btn-sm min-h-9 w-10 px-0"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

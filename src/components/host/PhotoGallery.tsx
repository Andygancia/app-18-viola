"use client";

import { useState } from "react";
import { buildZip } from "@/lib/zip";

export type GalleryPhoto = {
  id: string;
  url: string;
  fileName: string;
  mission: string;
  who: string;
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

export function PhotoGallery({ photos, zipName }: { photos: GalleryPhoto[]; zipName: string }) {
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

  if (photos.length === 0) return <p className="text-zinc-600">Nessuna foto per ora.</p>;

  return (
    <>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={downloadAll}
          disabled={busy}
          className="min-h-11 rounded-xl bg-zinc-900 px-4 font-medium text-white disabled:opacity-50"
        >
          Scarica tutte ({photos.length}) in un file zip
        </button>
        {progress && <p role="status" className="text-sm text-zinc-600">{progress}</p>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
      <ul className="grid grid-cols-2 gap-3">
        {photos.map((p) => (
          <li key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900">
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="block aspect-square bg-zinc-100">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed Supabase URLs, no Next image optimisation */}
              <img src={p.url} alt={`${p.mission} - ${p.who}`} loading="lazy" className="h-full w-full object-cover" />
            </a>
            <div className="flex flex-1 flex-col gap-1 p-2">
              <p className="line-clamp-2 text-sm font-medium">{p.mission}</p>
              <p className="text-xs text-zinc-600">
                {p.who} · {STATUS[p.status]}
              </p>
              <button
                type="button"
                onClick={() => downloadOne(p)}
                disabled={busy}
                className="mt-auto min-h-9 rounded-lg border border-zinc-300 text-sm disabled:opacity-50"
              >
                Scarica
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

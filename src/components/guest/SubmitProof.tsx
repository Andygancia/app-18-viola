"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createSubmission } from "@/app/home/actions";
import { compressImage } from "@/lib/images/compress";
import { createClient } from "@/lib/supabase/browser";

const MESSAGES = {
  already_submitted: "Questa missione è già stata inviata",
  phase_closed: "La serata è chiusa",
  unknown: "Qualcosa è andato storto, riprova",
} as const;

type Prepared = { submissionId: string; blob: Blob };

export function SubmitProof({
  assignmentId,
  requiresPhoto,
}: {
  assignmentId: number;
  requiresPhoto: boolean;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const blob = await compressImage(file);
      setPrepared({ submissionId: crypto.randomUUID(), blob });
      setPreview(URL.createObjectURL(blob));
    } catch {
      setPrepared(null);
      setPreview(null);
      setError("Non riusciamo a leggere questa foto, prova con un'altra");
    } finally {
      setBusy(false);
    }
  }

  function finish(res: Awaited<ReturnType<typeof createSubmission>>) {
    if (!res.ok) setError(MESSAGES[res.error]);
    else {
      setPrepared(null);
      setPreview(null);
    }
    setBusy(false);
  }

  function sendWithoutPhoto() {
    setError(null);
    setBusy(true);
    start(async () => {
      finish(await createSubmission({ assignmentId, photoPath: null }));
    });
  }

  async function sendPhoto() {
    if (!prepared) return;
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setError(MESSAGES.unknown);
      setBusy(false);
      return;
    }
    const path = `${auth.user.id}/${prepared.submissionId}.jpg`;
    const { error: upErr } = await supabase.storage
      .from("proofs")
      .upload(path, prepared.blob, { contentType: "image/jpeg", upsert: true });
    if (upErr) {
      setError("Caricamento non riuscito, riprova");
      setBusy(false);
      return;
    }
    start(async () => {
      finish(
        await createSubmission({ id: prepared.submissionId, assignmentId, photoPath: path }),
      );
    });
  }

  const primary = "rounded-xl bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50";

  return (
    <div className="mt-3 flex flex-col gap-2">
      {requiresPhoto ? (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onFile}
            className="hidden"
          />
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Anteprima della foto" className="max-h-64 rounded-xl object-contain" />
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className={
              prepared
                ? "rounded-xl border border-zinc-300 px-4 py-2 text-zinc-900 disabled:opacity-50"
                : primary
            }
          >
            {prepared ? "Cambia foto" : "Scatta o scegli una foto"}
          </button>
          {prepared && (
            <button type="button" disabled={busy} onClick={sendPhoto} className={primary}>
              {busy ? "Invio in corso..." : "Invia"}
            </button>
          )}
        </>
      ) : (
        <button type="button" disabled={busy} onClick={sendWithoutPhoto} className={primary}>
          Fatto
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

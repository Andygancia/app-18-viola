"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSubmission } from "@/app/(guest)/home/actions";
import { IconClock } from "@/components/vv/icons";
import { PROOF_SUCCESS_MS, ProofSuccess } from "@/components/vv/ProofSuccess";
import { useServerNow } from "@/lib/client/use-server-now";
import { compressImage } from "@/lib/images/compress";
import { formatClock } from "@/lib/missions/active";
import { normalizeTextProof, TEXT_PROOF_MAX } from "@/lib/missions/text-proof";
import { proofFlowOpen } from "@/lib/missions/proof-flow";
import { sendProof } from "@/lib/missions/send-proof";
import type { SubmissionError, SubmissionStatus } from "@/lib/missions/submit";
import { uploadProofXhr } from "@/lib/missions/upload-xhr";
import { createClient } from "@/lib/supabase/browser";
import { playSound } from "@/lib/vv/sound";

const MESSAGES = {
  already_submitted: "Questa missione è già stata inviata",
  phase_closed: "La serata è chiusa",
  expired: "Tempo scaduto",
  inactive: "Missione non più disponibile",
  vote_mission: "Questa missione si decide con il voto degli altri",
  duel_lost: "L'avversario è stato più veloce: duello perso.",
  unknown: "Qualcosa è andato storto, riprova",
} as const;

/** Server answers that no retry can change. */
type FinalError = Exclude<SubmissionError, "unknown">;
const isFinal = (e: SubmissionError): e is FinalError => e !== "unknown";

/** A compressed photo ready to send; the id is fixed before the upload so a retry reuses the same object. */
type Prepared = { submissionId: string; blob: Blob; url: string; uploaded: boolean };

export type ProofActionProps = {
  assignmentId: number;
  requiresPhoto: boolean;
  requiresText: boolean;
  title: string;
  expiresAt: string | null;
  serverNow: string;
  points: number;
  /**
   * True while the flow owns the screen (preview, sending, success, or a final error inside the preview).
   * The detail page keeps its active layout meanwhile, so a refresh after sending, or the timer
   * running out, does not unmount the flow halfway.
   */
  onFlowChange?: (open: boolean) => void;
};

/**
 * Action area of an active mission detail.
 * Photo: "SCATTA LA PROVA" → full-screen preview ("INVIA PROVA" / "RIFAI FOTO") → upload with
 * progress → success animation → Home. A failed upload or submit keeps the photo and offers
 * "RIPROVA INVIO", which skips the upload when the photo is already in Storage.
 * No photo: "HO FINITO" → confirm → success animation → Home.
 */
export function ProofAction({
  assignmentId,
  requiresPhoto,
  requiresText,
  title,
  expiresAt,
  serverNow,
  points,
  onFlowChange,
}: ProofActionProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  /** A retryable failure (network, upload, unknown server error). */
  const [failed, setFailed] = useState(false);
  const [finalError, setFinalError] = useState<FinalError | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState("");
  const [success, setSuccess] = useState<SubmissionStatus | null>(null);
  /** No session in the browser: retrying cannot help, the guest has to log in again. */
  const [signedOut, setSignedOut] = useState(false);
  /** Synchronous double-tap guard: state updates land a render later than a second tap. */
  const busyRef = useRef(false);

  const flowOpen = proofFlowOpen({
    previewOpen: !!prepared,
    sending,
    success: !!success,
  });
  useEffect(() => {
    onFlowChange?.(flowOpen);
  }, [flowOpen, onFlowChange]);

  // Free the preview object URL when the photo is replaced or the flow closes.
  const previewUrl = prepared?.url;
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => router.push("/home"), PROOF_SUCCESS_MS);
    return () => clearTimeout(t);
  }, [success, router]);

  function showFinal(error: FinalError) {
    setFinalError(error);
    if (error === "expired") playSound("expired");
    // The mission changed state on the server (expired, sent by a teammate...): reload the
    // page data so the detail shows it once the message is dismissed.
    router.refresh();
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset so picking the same file again still fires onChange.
    e.target.value = "";
    if (!file) return;
    setInlineError(null);
    setFailed(false);
    setReading(true);
    try {
      const blob = await compressImage(file);
      setPrepared({ submissionId: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), uploaded: false });
    } catch {
      setPrepared(null);
      setInlineError("Non riusciamo a leggere questa foto, prova con un'altra");
    } finally {
      setReading(false);
    }
  }

  async function sendPhoto() {
    if (!prepared || busyRef.current) return;
    busyRef.current = true;
    setSending(true);
    setFailed(false);
    setProgress(prepared.uploaded ? 100 : 0);
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!session) {
        setSignedOut(true);
        return;
      }
      const out = await sendProof({
        userId: session.user.id,
        submissionId: prepared.submissionId,
        assignmentId,
        alreadyUploaded: prepared.uploaded,
        upload: (path, onProgress) => uploadProofXhr(path, prepared.blob, session.access_token, onProgress),
        submit: createSubmission,
        onProgress: setProgress,
      });
      if (out.kind === "upload_failed") {
        setFailed(true);
        return;
      }
      if (out.result.ok) {
        setSuccess(out.result.status);
        return;
      }
      setPrepared({ ...prepared, uploaded: true });
      if (isFinal(out.result.error)) showFinal(out.result.error);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  }

  async function sendWithoutPhoto(note?: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setConfirming(false);
    setInlineError(null);
    setSending(true);
    try {
      const res = await createSubmission({ assignmentId, photoPath: null, ...(note !== undefined ? { note } : {}) });
      if (res.ok) setSuccess(res.status);
      else if (isFinal(res.error)) showFinal(res.error);
      else setInlineError(MESSAGES.unknown);
    } catch {
      setInlineError(MESSAGES.unknown);
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  }

  /** Leaves the preview (or a final error) and goes back to the detail. */
  function close() {
    setPrepared(null);
    setFailed(false);
    setFinalError(null);
    setSignedOut(false);
  }

  if (success) return <ProofSuccess status={success} points={points} />;

  const fileInput = (
    <input ref={inputRef} type="file" accept="image/*" onChange={onFile} className="hidden" data-testid="proof-file" />
  );
  const pickPhoto = () => inputRef.current?.click();

  if (requiresPhoto && prepared) {
    return (
      <>
        {fileInput}
        <PreviewScreen
          title={title}
          expiresAt={expiresAt}
          serverNow={serverNow}
          photoUrl={prepared.url}
          sending={sending}
          progress={progress}
          failed={failed}
          finalError={finalError}
          signedOut={signedOut}
          reading={reading}
          onSend={sendPhoto}
          onRetake={pickPhoto}
          onClose={close}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {requiresText ? (
        finalError ? null : (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={TEXT_PROOF_MAX}
              rows={5}
              placeholder="Scrivi la tua prova"
              aria-label="Scrivi la tua prova"
              data-testid="proof-text"
              disabled={sending}
              className="w-full resize-none rounded-xl border border-vv-violet/35 bg-vv-card2 p-3 text-sm text-vv-text placeholder:text-vv-text2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac disabled:opacity-60"
            />
            <p className="text-right font-vv-mono text-[11px] text-vv-text2">
              {text.length}/{TEXT_PROOF_MAX}
            </p>
            <button
              type="button"
              disabled={sending || normalizeTextProof(text) === null}
              onClick={() => sendWithoutPhoto(text)}
              className="vv-btn w-full tracking-[1px]"
            >
              {sending ? "Invio in corso..." : "INVIA PROVA"}
            </button>
          </>
        )
      ) : requiresPhoto ? (
        <>
          {fileInput}
          <button type="button" disabled={reading} onClick={pickPhoto} className="vv-btn w-full tracking-[1px]">
            SCATTA LA PROVA
          </button>
        </>
      ) : finalError ? null : confirming ? (
        <ConfirmBox
          text="Confermi di aver completato la missione?"
          busy={sending}
          onConfirm={() => sendWithoutPhoto()}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <button
          type="button"
          disabled={sending}
          onClick={() => setConfirming(true)}
          className="vv-btn w-full tracking-[1px]"
        >
          HO FINITO
        </button>
      )}
      {(finalError || inlineError) && (
        <p role="alert" className="text-center text-sm text-vv-ko">
          {finalError ? MESSAGES[finalError] : inlineError}
        </p>
      )}
    </div>
  );
}

function PreviewScreen({
  title,
  expiresAt,
  serverNow,
  photoUrl,
  sending,
  progress,
  failed,
  finalError,
  signedOut,
  reading,
  onSend,
  onRetake,
  onClose,
}: {
  title: string;
  expiresAt: string | null;
  serverNow: string;
  photoUrl: string;
  sending: boolean;
  progress: number;
  failed: boolean;
  finalError: FinalError | null;
  signedOut: boolean;
  reading: boolean;
  onSend: () => void;
  onRetake: () => void;
  onClose: () => void;
}) {
  const nowMs = useServerNow(serverNow);
  const remaining = expiresAt ? Date.parse(expiresAt) - nowMs : null;
  const secondary =
    "min-h-12 w-full rounded-xl border border-vv-violet/50 bg-transparent px-4 py-3 font-vv-sans text-[15px] font-semibold tracking-[1px] text-vv-lilac hover:border-vv-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac disabled:opacity-50";

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col gap-3 overflow-y-auto bg-vv-bg px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] text-vv-text"
      role="dialog"
      aria-modal="true"
      aria-label="Anteprima della prova"
      data-testid="proof-preview"
    >
      <button
        type="button"
        onClick={onClose}
        disabled={sending}
        className="self-start text-[13px] text-vv-lilac disabled:opacity-50"
      >
        ‹ Indietro
      </button>
      <p className="flex items-center justify-center gap-1.5 text-center font-vv-mono text-[10px] uppercase tracking-[1.5px] text-vv-violet">
        <span className="truncate">{title}</span>
        {remaining !== null && (
          <span className="flex shrink-0 items-center gap-1 tabular-nums" role="timer">
            · <IconClock size={11} /> {formatClock(remaining)}
          </span>
        )}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
      <img
        src={photoUrl}
        alt="Anteprima della foto"
        className="min-h-0 w-full flex-1 rounded-[14px] border border-vv-violet/35 bg-vv-card object-contain"
      />
      {signedOut ? (
        <p role="alert" className="text-center text-sm text-vv-ko">
          Non riusciamo a trovare il tuo profilo.{" "}
          <Link href="/login" className="text-vv-lilac underline">
            Accedi di nuovo
          </Link>
        </p>
      ) : finalError ? (
        <p role="alert" className="text-center text-sm text-vv-ko">
          {MESSAGES[finalError]}
        </p>
      ) : (
        <>
          {failed && !sending && (
            <p role="alert" className="text-center font-vv-mono text-xs tracking-[1.5px] text-vv-ko">
              TRASMISSIONE FALLITA
            </p>
          )}
          <button
            type="button"
            onClick={onSend}
            disabled={sending || reading}
            aria-busy={sending}
            className="vv-btn w-full tracking-[1px] disabled:opacity-85"
          >
            {sending ? `TRASMISSIONE IN CORSO • ${progress}%` : failed ? "RIPROVA INVIO" : "INVIA PROVA"}
          </button>
          {sending ? (
            <div
              className="h-1.5 overflow-hidden rounded-full bg-vv-card2"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label="Avanzamento invio"
            >
              <div
                className="h-full rounded-full bg-vv-violet transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          ) : (
            <button type="button" onClick={onRetake} disabled={reading} className={secondary}>
              RIFAI FOTO
            </button>
          )}
        </>
      )}
    </div>
  );
}

function ConfirmBox({
  text,
  busy,
  onConfirm,
  onCancel,
}: {
  text: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="group" aria-label="Conferma invio" className="flex flex-col gap-3 rounded-xl border border-vv-violet/35 bg-vv-card2 p-3">
      <p className="text-sm text-vv-text">{text}</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onConfirm} className="vv-btn flex-1">
          {busy ? "Invio in corso..." : "Sì, invia"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="min-h-12 rounded-xl border border-vv-violet/50 px-4 py-3 font-medium text-vv-lilac hover:border-vv-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac disabled:opacity-50"
        >
          Annulla
        </button>
      </div>
    </div>
  );
}

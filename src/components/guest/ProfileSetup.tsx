"use client";

import { useEffect, useId, useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { saveProfile } from "@/app/(guest)/home/actions";
import { Avatar } from "@/components/Avatar";
import { IconPhoto } from "@/components/vv/icons";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { NETWORK_ERROR } from "@/lib/client/safe-action";
import { compressAvatar } from "@/lib/images/compress";
import { normalizeNickname, validateNickname } from "@/lib/profile/nickname";
import { withTimeout } from "@/lib/tutorial/timeout";
import { createClient } from "@/lib/supabase/browser";

const MESSAGES = {
  length: "Il soprannome deve avere da 2 a 20 caratteri",
  taken: "Questo soprannome è già preso",
  invalid_path: "Qualcosa è andato storto, riprova",
  unknown: "Qualcosa è andato storto, riprova",
} as const;

// Tutorial step: fills the step's height so "Continua" sits at the bottom, like the other steps.
const TUTORIAL_LAYOUT = "flex flex-1 flex-col gap-5 pb-[calc(4px+env(safe-area-inset-bottom))]";

// A picked photo, compressed; `path` is set once it is uploaded so a retry does not upload it again.
type Picked = { blob: Blob; url: string; path: string | null };

export function ProfileSetup({
  initialNickname,
  avatarUrl,
  mode,
  onDone,
}: {
  initialNickname: string | null;
  avatarUrl: string | null;
  /**
   * setup: full screen of its own; edit: inside the settings sheet; tutorial: a tutorial step
   * ("Continua", then onDone); readonly: the tutorial replay, shows the profile without saving.
   */
  mode: "setup" | "edit" | "tutorial" | "readonly";
  /** Tutorial and readonly modes: called after a successful save, or when there is nothing to save. */
  onDone?: () => void;
}) {
  const router = useRouter();
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [nickname, setNickname] = useState(initialNickname ?? "");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Keyed on the URL, not the object: recording the uploaded path must not revoke the preview.
  const pickedUrl = picked?.url;
  useEffect(() => {
    return () => {
      if (pickedUrl) URL.revokeObjectURL(pickedUrl);
    };
  }, [pickedUrl]);

  const previewUrl = picked ? picked.url : removed ? null : avatarUrl;
  const initial = Array.from(normalizeNickname(nickname) || initialNickname || "?")[0].toUpperCase();
  const isSetup = mode === "setup";
  const isTutorial = mode === "tutorial";

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset so picking the same file again still fires onChange.
    e.target.value = "";
    if (!file) return;
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      const blob = await compressAvatar(file);
      setPicked({ blob, url: URL.createObjectURL(blob), path: null });
      setRemoved(false);
    } catch {
      setError("Non riusciamo a leggere questa foto, prova con un'altra");
    } finally {
      setBusy(false);
    }
  }

  function removePhoto() {
    setPicked(null);
    setRemoved(true);
    setSaved(false);
    setError(null);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const checked = validateNickname(nickname);
    if (!checked.ok) {
      setError(MESSAGES.length);
      return;
    }
    // Tutorial with an existing nickname: "Continua" goes on without forcing an edit.
    if (isTutorial && checked.value === initialNickname && !picked && !removed) {
      onDone?.();
      return;
    }
    // Tutorial only: a stalled call becomes the network error instead of hanging. Idempotent calls.
    const limit = <T,>(work: Promise<T>) => (isTutorial ? withTimeout(work) : work);
    setBusy(true);
    try {
      let avatarPath: string | null | undefined;
      if (picked) {
        avatarPath = picked.path;
        if (!avatarPath) {
          const supabase = createClient();
          const { data: auth } = await limit(supabase.auth.getUser());
          if (!auth.user) {
            setError(MESSAGES.unknown);
            return;
          }
          const path = `${auth.user.id}/${crypto.randomUUID()}.jpg`;
          const { error: upErr } = await limit(
            supabase.storage
              .from("avatars")
              .upload(path, picked.blob, { contentType: "image/jpeg", upsert: false }),
          );
          if (upErr) {
            setError("Caricamento non riuscito, riprova");
            return;
          }
          avatarPath = path;
          setPicked({ ...picked, path });
        }
      } else if (removed) {
        avatarPath = null;
      }

      const res = await limit(saveProfile({ nickname: checked.value, avatarPath }));
      if (!res.ok) {
        setError(MESSAGES[res.error]);
        return;
      }
      setNickname(checked.value);
      setPicked(null);
      setRemoved(false);
      if (mode === "edit") setSaved(true);
      router.refresh();
      if (isTutorial) onDone?.();
    } catch (err) {
      unstable_rethrow(err);
      setError(NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  }

  // Setup is a full screen of its own (no shell); edit mode sits inside the settings sheet.
  const field = "vv-input";
  const secondary =
    "min-h-11 rounded-xl border border-vv-violet/60 bg-vv-card2 px-4 py-2 text-left text-sm text-vv-text transition-colors hover:border-vv-violet disabled:opacity-50";

  if (mode === "readonly") {
    return (
      <div className={TUTORIAL_LAYOUT}>
        <h2 className="font-display text-2xl font-bold text-vv-text">Il tuo profilo</h2>
        <div className="flex items-center gap-4">
          <Avatar url={avatarUrl} name={initial} size="lg" tone="vv" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="vv-label">Soprannome</span>
            <span className="truncate text-lg text-vv-text">{initialNickname ?? "Nessun soprannome"}</span>
          </div>
        </div>
        <p className="text-[15px] text-vv-text2">Puoi cambiarli quando vuoi da Impostazioni.</p>
        <button type="button" onClick={onDone} className="vv-btn mt-auto w-full">
          Continua
        </button>
      </div>
    );
  }

  const form = (
    <form
      onSubmit={onSubmit}
      className={isSetup ? "vv-card flex flex-col gap-5" : isTutorial ? TUTORIAL_LAYOUT : "flex flex-col gap-5"}
    >
      {isSetup ? (
        <h1 className="font-display text-2xl font-bold text-vv-text">Come vuoi farti chiamare?</h1>
      ) : isTutorial ? (
        <h2 className="font-display text-2xl font-bold text-vv-text">Il tuo profilo</h2>
      ) : (
        <h2 className="font-display text-lg font-bold text-vv-text">Il tuo profilo</h2>
      )}

      <div className="flex items-center gap-4">
        <Avatar url={previewUrl} name={initial} size="lg" tone="vv" />
        <div className="flex flex-col gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={onFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className={secondary}
          >
            <IconPhoto size={16} className="mr-2 inline-block align-[-3px] text-vv-lilac" />
            {previewUrl ? "Cambia foto" : "Aggiungi una foto (facoltativa)"}
          </button>
          {!isSetup && previewUrl && (
            <button type="button" disabled={busy} onClick={removePhoto} className={secondary}>
              Togli foto
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="vv-label">
          Soprannome
        </label>
        <input
          id={inputId}
          name="nickname"
          value={nickname}
          onChange={(e) => {
            setNickname(e.target.value);
            setSaved(false);
          }}
          maxLength={40}
          autoComplete="nickname"
          required
          className={field}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-vv-ok">
          Profilo salvato
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className={isTutorial ? "vv-btn mt-auto w-full" : "vv-btn w-full"}
      >
        {busy ? "Salvataggio..." : isSetup || isTutorial ? "Continua" : "Salva"}
      </button>
    </form>
  );

  if (!isSetup) return form;

  // Covers the page it is rendered in, so the setup screen is dark edge to edge.
  return (
    <div className="vv-theme fixed inset-0 z-40 overflow-y-auto">
      <VvBodyTheme />
      <div className="mx-auto flex min-h-full w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
        <p className="vv-logo text-center text-4xl">VV18</p>
        {form}
      </div>
    </div>
  );
}

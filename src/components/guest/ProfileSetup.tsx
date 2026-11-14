"use client";

import { useEffect, useId, useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { saveProfile } from "@/app/home/actions";
import { NETWORK_ERROR } from "@/lib/client/safe-action";
import { compressAvatar } from "@/lib/images/compress";
import { normalizeNickname, validateNickname } from "@/lib/profile/nickname";
import { createClient } from "@/lib/supabase/browser";

const MESSAGES = {
  length: "Il soprannome deve avere da 2 a 20 caratteri",
  taken: "Questo soprannome è già preso",
  invalid_path: "Qualcosa è andato storto, riprova",
  unknown: "Qualcosa è andato storto, riprova",
} as const;

// A picked photo, compressed; `path` is set once it is uploaded so a retry does not upload it again.
type Picked = { blob: Blob; url: string; path: string | null };

export function ProfileSetup({
  initialNickname,
  avatarUrl,
  mode,
}: {
  initialNickname: string | null;
  avatarUrl: string | null;
  mode: "setup" | "edit";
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
    setBusy(true);
    try {
      let avatarPath: string | null | undefined;
      if (picked) {
        avatarPath = picked.path;
        if (!avatarPath) {
          const supabase = createClient();
          const { data: auth } = await supabase.auth.getUser();
          if (!auth.user) {
            setError(MESSAGES.unknown);
            return;
          }
          const path = `${auth.user.id}/${crypto.randomUUID()}.jpg`;
          const { error: upErr } = await supabase.storage
            .from("avatars")
            .upload(path, picked.blob, { contentType: "image/jpeg", upsert: false });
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

      const res = await saveProfile({ nickname: checked.value, avatarPath });
      if (!res.ok) {
        setError(MESSAGES[res.error]);
        return;
      }
      setNickname(checked.value);
      setPicked(null);
      setRemoved(false);
      if (!isSetup) setSaved(true);
      router.refresh();
    } catch (err) {
      unstable_rethrow(err);
      setError(NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900";
  const secondary = "rounded-xl border border-zinc-300 bg-white px-4 py-2 text-zinc-900 disabled:opacity-50";

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900"
    >
      {isSetup ? (
        <h1 className="text-2xl font-bold">Come vuoi farti chiamare?</h1>
      ) : (
        <h2 className="text-lg font-semibold">Il tuo profilo</h2>
      )}

      <div className="flex items-center gap-4">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="La tua foto profilo"
            className="h-20 w-20 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-3xl font-semibold text-zinc-700"
          >
            {initial}
          </span>
        )}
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
            {previewUrl ? "Cambia foto" : "Aggiungi una foto (facoltativa)"}
          </button>
          {!isSetup && previewUrl && (
            <button type="button" disabled={busy} onClick={removePhoto} className={secondary}>
              Togli foto
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-sm font-medium">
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
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-green-700">
          Profilo salvato
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="rounded-xl bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50"
      >
        {busy ? "Salvataggio..." : isSetup ? "Continua" : "Salva"}
      </button>
    </form>
  );
}

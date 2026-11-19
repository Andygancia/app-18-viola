"use client";

import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import type { InstallPlatform } from "@/lib/install/gate";
import {
  AndroidAddFigure,
  AndroidGenericMenuFigure,
  AndroidMenuFigure,
  AppIcon,
  HomeIconFigure,
  IosAddFigure,
  IosMoreFigure,
  IosShareFigure,
  OpenInSafariFigure,
  ShareIcon,
} from "./installFigures";

const COPY = {
  title: "Aggiungi VV18 alla Home",
  subtitle: "Così ricevi gli avvisi delle missioni e la apri con un tocco.",
  iosShareSafari: "Tocca ••• in basso a destra, poi «Condividi»",
  iosShareSafariDirect: "Se in basso vedi già il quadrato con la freccia, toccalo direttamente.",
  iosShareChrome: "Tocca Condividi, in alto a destra",
  iosShareHint: "Il quadrato con la freccia verso l'alto.",
  iosMore: "Tocca «Visualizza altro»",
  iosMoreHint: "Il cerchio con la freccia verso il basso, nell'ultima fila. Se vedi già un elenco di voci, salta al passo dopo.",
  iosAdd: "Scorri in basso e scegli «Aggiungi alla schermata Home», poi «Aggiungi»",
  openFromIcon: "Apri VV18 dall'icona sulla Home",
  iosNote: "Dall'icona entri con il tuo nome e PIN.",
  openInSafari: "Apri questa pagina in Safari",
  openInSafariHint: "Copia il link, apri Safari e incollalo nella barra dell'indirizzo.",
  androidMenu: "Tocca il menu ⋮ in alto a destra",
  androidMenuGeneric: "Apri il menu del browser",
  androidAdd: "Scegli «Aggiungi a schermata Home» o «Installa app»",
  androidOpenInChromeHint: "Se manca la voce, nel menu prova «Apri in Chrome»",
  androidOtherHint: "Se non trovi la voce, apri la pagina in Chrome",
  install: "Installa VV18",
  installing: "Un attimo...",
  afterInstall: "Poi apri VV18 dall'icona sulla Home",
  installed: "Fatto! Apri VV18 dall'icona sulla Home",
  alreadyAdded: "Se l'hai già aggiunta, chiudi questa pagina e apri VV18 dall'icona sulla Home.",
  copyLink: "Copia link",
  linkCopied: "Link copiato",
  copyFallback: "Copia questo indirizzo:",
  staff: "Sei dello staff?",
  cantAdd: "Non riesco ad aggiungerla",
  confirm:
    "Senza l'icona sulla Home non riceverai gli avvisi delle missioni. Vuoi continuare dal sito?",
  continueSite: "Continua dal sito",
  retry: "Riprovo",
} as const;

export type InstallGuideScreenProps = {
  platform: Exclude<InstallPlatform, "desktop">;
  /** Android: a deferred beforeinstallprompt is available. */
  canPrompt: boolean;
  onInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  /** appinstalled fired or the prompt was accepted. */
  installed: boolean;
  /** After the guest confirms "Continua dal sito". */
  onSkip: () => void;
  onStaff: () => void;
};

type Step = { text: ReactNode; hint?: ReactNode; Figure?: ComponentType };

const IOS_MORE: Step = { text: COPY.iosMore, hint: COPY.iosMoreHint, Figure: IosMoreFigure };
const IOS_ADD: Step = { text: COPY.iosAdd, Figure: IosAddFigure };
const OPEN_ICON: Step = { text: COPY.openFromIcon, Figure: HomeIconFigure };
const ANDROID_ADD: Step = { text: COPY.androidAdd, Figure: AndroidAddFigure };

function SafariShare() {
  return <IosShareFigure browser="safari" />;
}
function ChromeShare() {
  return <IosShareFigure browser="chrome" />;
}

const STEPS: Record<"ios-safari" | "ios-chrome" | "android-manual" | "android-other", Step[]> = {
  "ios-safari": [
    {
      text: COPY.iosShareSafari,
      hint: (
        <>
          <ShareIcon size={16} className="inline align-[-3px] text-vv-lilac" /> {COPY.iosShareSafariDirect}
        </>
      ),
      Figure: SafariShare,
    },
    IOS_MORE,
    IOS_ADD,
    OPEN_ICON,
  ],
  "ios-chrome": [
    {
      text: COPY.iosShareChrome,
      hint: (
        <>
          <ShareIcon size={16} className="inline align-[-3px] text-vv-lilac" /> {COPY.iosShareHint}
        </>
      ),
      Figure: ChromeShare,
    },
    IOS_MORE,
    IOS_ADD,
    OPEN_ICON,
  ],
  "android-manual": [{ text: COPY.androidMenu, hint: COPY.androidOpenInChromeHint, Figure: AndroidMenuFigure }, ANDROID_ADD, OPEN_ICON],
  "android-other": [{ text: COPY.androidMenuGeneric, Figure: AndroidGenericMenuFigure }, ANDROID_ADD, OPEN_ICON],
};

/**
 * Full-screen "Aggiungi VV18 alla Home" guide, shown to guests who opened the app in the
 * browser: illustrated steps for their phone and browser, a one-tap install where Android
 * offers it, and two small exits at the bottom (staff, and "continue from the site" after
 * a warning that mission alerts need the icon).
 */
export function InstallGuideScreen({
  platform,
  canPrompt,
  onInstall,
  installed,
  onSkip,
  onStaff,
}: InstallGuideScreenProps) {
  const [confirming, setConfirming] = useState(false);
  const titleId = useId();

  return (
    // Modal: screen readers stay inside, and SwipeTabs stands down while it is open.
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="vv-theme fixed inset-0 z-50 flex flex-col">
      <VvBodyTheme />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-sm flex-col px-5 pb-[calc(12px+env(safe-area-inset-bottom))] pt-[calc(28px+env(safe-area-inset-top))] motion-safe:animate-[vv-fade-in_300ms_ease-out]">
          <header className="flex flex-col items-center gap-3 text-center">
            <AppIcon size={64} />
            <h1 id={titleId} className="font-display text-[28px] font-bold leading-tight text-vv-text">{COPY.title}</h1>
            <p className="text-[16px] leading-snug text-vv-text2">{COPY.subtitle}</p>
          </header>

          <div className="mt-8 flex flex-col gap-8">
            <PlatformBody platform={platform} canPrompt={canPrompt} onInstall={onInstall} installed={installed} />
          </div>

          <footer className="mt-auto flex flex-wrap items-center justify-center gap-x-2 pt-10">
            <button
              type="button"
              onClick={onStaff}
              className="min-h-11 whitespace-nowrap rounded-lg px-2 text-sm text-vv-text2 underline-offset-4 hover:text-vv-text hover:underline focus-visible:outline-2 focus-visible:outline-vv-lilac"
            >
              {COPY.staff}
            </button>
            <span aria-hidden="true" className="text-vv-text2/50">
              ·
            </span>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="min-h-11 whitespace-nowrap rounded-lg px-2 text-sm text-vv-text2 underline-offset-4 hover:text-vv-text hover:underline focus-visible:outline-2 focus-visible:outline-vv-lilac"
            >
              {COPY.cantAdd}
            </button>
          </footer>
        </div>
      </main>
      {confirming && <SkipConfirm onSkip={onSkip} onClose={() => setConfirming(false)} />}
    </div>
  );
}

function PlatformBody({
  platform,
  canPrompt,
  onInstall,
  installed,
}: Pick<InstallGuideScreenProps, "platform" | "canPrompt" | "onInstall" | "installed">) {
  switch (platform) {
    case "ios-safari":
    case "ios-chrome":
      return (
        <>
          <Steps steps={STEPS[platform]} />
          <Note>{COPY.iosNote}</Note>
          <AlreadyAdded />
        </>
      );
    case "ios-other":
      return (
        <>
          <Steps steps={[{ text: COPY.openInSafari, hint: COPY.openInSafariHint, Figure: OpenInSafariFigure }]} />
          <CopyLink />
          <AlreadyAdded />
        </>
      );
    case "android-chrome":
      return <AndroidChrome canPrompt={canPrompt} onInstall={onInstall} installed={installed} />;
    case "android-other":
      return (
        <>
          <Steps steps={STEPS["android-other"]} />
          <div className="flex flex-col gap-3">
            <Note>{COPY.androidOtherHint}</Note>
            <CopyLink />
          </div>
          <AlreadyAdded />
        </>
      );
  }
}

/** One-tap install when Chrome offers it; the manual steps when it does not or the guest says no. */
function AndroidChrome({
  canPrompt,
  onInstall,
  installed,
}: Pick<InstallGuideScreenProps, "canPrompt" | "onInstall" | "installed">) {
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [manual, setManual] = useState(false);

  if (installed || accepted) {
    return (
      <div role="status" className="vv-card flex flex-col items-center gap-3 py-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-vv-ok/15 text-2xl text-vv-ok">
          ✓
        </span>
        <p className="font-display text-xl font-bold text-vv-text">{COPY.installed}</p>
      </div>
    );
  }

  if (canPrompt && !manual) {
    async function install() {
      if (pending) return;
      setPending(true);
      try {
        const outcome = await onInstall();
        if (outcome === "accepted") setAccepted(true);
        else setManual(true);
      } catch {
        setManual(true);
      } finally {
        setPending(false);
      }
    }
    return (
      <>
        <button type="button" onClick={() => void install()} disabled={pending} className="vv-btn min-h-14 w-full text-lg">
          {pending ? COPY.installing : COPY.install}
        </button>
        <Steps steps={[{ text: COPY.afterInstall, Figure: HomeIconFigure }]} />
      </>
    );
  }

  return (
    <>
      <Steps steps={STEPS["android-manual"]} />
      <div className="flex flex-col gap-3">
        <Note>{COPY.androidOtherHint}</Note>
        <CopyLink />
      </div>
      <AlreadyAdded />
    </>
  );
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex flex-col gap-8">
      {steps.map(({ text, hint, Figure }, i) => (
        <li key={i} className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            {steps.length > 1 && (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-vv-violet font-display text-base font-bold text-white shadow-[0_0_12px_rgb(168_85_247/0.5)]">
                {i + 1}
              </span>
            )}
            <div className="flex flex-col gap-1 pt-0.5">
              <p className="text-[18px] font-semibold leading-snug text-vv-text">{text}</p>
              {hint && <p className="text-[14px] leading-snug text-vv-text2">{hint}</p>}
            </div>
          </div>
          {Figure && <Figure />}
        </li>
      ))}
    </ol>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-vv-violet/35 bg-vv-card2 px-4 py-3 text-center text-[15px] text-vv-text">
      {children}
    </p>
  );
}

function AlreadyAdded() {
  return <p className="text-center text-sm leading-snug text-vv-text2">{COPY.alreadyAdded}</p>;
}

/** Copies the current address; where the clipboard is blocked (in-app browsers), shows it to select. */
function CopyLink() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(window.location.href);
      setState("copied");
    } catch {
      setUrl(window.location.href);
      setState("failed");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void copy()} className="vv-btn w-full">
        {COPY.copyLink}
      </button>
      <p aria-live="polite" className="text-center text-sm text-vv-ok">
        {state === "copied" ? COPY.linkCopied : ""}
      </p>
      {state === "failed" && (
        <label className="flex flex-col gap-1 text-sm text-vv-text2">
          {COPY.copyFallback}
          <input
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
            className="vv-input select-all font-vv-mono text-[13px]"
          />
        </label>
      )}
    </div>
  );
}

/** "Non riesco ad aggiungerla": a warning that alerts need the icon, then the way out. */
function SkipConfirm({ onSkip, onClose }: { onSkip: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      try {
        d.showModal();
      } catch {
        d.setAttribute("open", ""); // fixed + z-[60] is the fallback
      }
    }
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="install-skip-text"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-[60] m-0 h-dvh max-h-none w-full max-w-none items-center justify-center border-0 bg-black/70 p-5 text-vv-text open:flex"
    >
      <div className="vv-theme flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-vv-violet/40 bg-vv-card p-5 shadow-[0_0_30px_rgb(168_85_247/0.25)] motion-safe:animate-[vv-fade-in_200ms_ease-out_both]">
        <p id="install-skip-text" className="text-[16px] leading-snug">
          {COPY.confirm}
        </p>
        <div className="flex flex-col gap-2">
          <button type="button" autoFocus onClick={onClose} className="vv-btn w-full">
            {COPY.retry}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSkip();
            }}
            className="vv-btn-quiet w-full"
          >
            {COPY.continueSite}
          </button>
        </div>
      </div>
    </dialog>
  );
}

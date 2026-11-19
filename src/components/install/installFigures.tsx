import type { ReactNode } from "react";
import { Card, GLOW, Phone } from "@/components/tutorial/figures";

/*
 * Drawn pieces of a phone for the "Aggiungi VV18 alla Home" guide: the browser bars with the
 * control to tap lit up, the share sheet, the browser menu, the home screen with the VV18 icon.
 * Each figure is a crop of the tutorial's phone (the top or the bottom of it), so the part that
 * matters stays big. Decorative only (aria-hidden): the step text says it all. Motion-safe only.
 */

/** iOS "Condividi": a rounded square open at the top, with an arrow rising out of it. */
export function ShareIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M8.5 9.5H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1.5" />
      <path d="M12 2.5v12.5" />
      <path d="M8.5 6 12 2.5 15.5 6" />
    </svg>
  );
}

/** Android "⋮": three dots in a column. */
export function MenuDotsIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  );
}

/** "≡": the menu of browsers that keep it at the bottom (Samsung Internet). */
function MenuLinesIcon({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

/** The app icon as it appears on the home screen: two interlocked V on black. */
export function AppIcon({ size = 44 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" className="shrink-0 rounded-[22%]">
      <rect width="48" height="48" fill="#0d0814" />
      <path d="M8 13h7l7 17-3.5 8z" fill="#a855f7" />
      <path d="M18 13h7l5 12-3.5 8z" fill="#a855f7" />
      <path d="M33 13h7L29 38l-3.5-8z" fill="#d8b4fe" />
    </svg>
  );
}

/** Shows the top or bottom `height` px of a phone, fading out where it is cut. */
function Crop({ side, height, children }: { side: "top" | "bottom"; height: number; children: ReactNode }) {
  const fade =
    side === "top"
      ? "[mask-image:linear-gradient(to_bottom,black_70%,transparent)]"
      : "[mask-image:linear-gradient(to_top,black_70%,transparent)]";
  return (
    <div aria-hidden="true" className={`relative mx-auto w-[250px] overflow-hidden ${fade}`} style={{ height }}>
      <div className={`absolute inset-x-0 ${side === "top" ? "top-0" : "bottom-0"}`}>{children}</div>
    </div>
  );
}

/** A lit control with a tap ring around it. */
function Tap({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`relative flex items-center justify-center rounded-lg text-vv-lilac ${GLOW} ${className}`}>
      {children}
      <span className="pointer-events-none absolute -inset-1.5 rounded-xl border-2 border-white/50 motion-safe:animate-[vv-pulse_1.8s_ease-in-out_infinite]" />
    </span>
  );
}

/** A faded page behind the browser bars. */
function PageBehind() {
  return (
    <>
      <Card className="h-14 opacity-40" />
      <Card className="h-20 opacity-40" />
      <Card className="h-14 opacity-40" />
      <Card className="h-20 opacity-40" />
    </>
  );
}

function AddressPill({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return (
    <span
      className={`flex h-8 items-center gap-1.5 rounded-xl bg-[#241833] px-2.5 text-[11px] text-vv-text2 ${className}`}
    >
      <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
      </svg>
      <span className="flex-1 truncate text-center text-vv-text">vv18</span>
      {children}
    </span>
  );
}

/** Step 1 on iPhone: Safari's share button in the bottom toolbar, Chrome's in the address bar. */
export function IosShareFigure({ browser }: { browser: "safari" | "chrome" }) {
  if (browser === "chrome") {
    return (
      <Crop side="top" height={150}>
        <Phone>
          <AddressPill className="-mx-1 mt-1">
            <Tap className="h-7 w-7">
              <ShareIcon size={16} />
            </Tap>
          </AddressPill>
          <PageBehind />
        </Phone>
      </Crop>
    );
  }
  // Safari on iOS 26: compact bottom bar (‹, address, •••); ••• opens a menu that starts with Condividi.
  return (
    <Crop side="bottom" height={200}>
      <Phone>
        <PageBehind />
        <div className="relative -mx-2.5 mt-auto flex flex-col gap-2 px-2.5 pb-3 pt-2">
          <span className="absolute -top-[86px] right-2 flex w-[150px] flex-col gap-0.5 rounded-xl border border-vv-violet/40 bg-vv-card p-1.5 shadow-[0_-8px_24px_rgb(0_0_0/0.5)] motion-safe:animate-[vv-sheet-up_400ms_ease-out_both]">
            <SheetRow label="Condividi" icon={<ShareIcon size={13} />} lit />
            <SheetRow label="Preferiti" icon="☆" />
          </span>
          <div className="flex items-center gap-2 text-vv-text2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#241833] text-xl leading-none">‹</span>
            <AddressPill className="flex-1" />
            <Tap className="h-8 w-8 rounded-full">
              <span className="text-[13px] font-bold tracking-[1px]">•••</span>
            </Tap>
          </div>
        </div>
      </Phone>
    </Crop>
  );
}

function SheetRow({ label, icon, lit = false }: { label: string; icon: ReactNode; lit?: boolean }) {
  return (
    <span
      className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[11px] ${
        lit ? `bg-vv-violet/20 font-semibold text-vv-text ${GLOW}` : "text-vv-text2"
      }`}
    >
      {label}
      <span className="flex w-4 justify-center text-vv-lilac">{icon}</span>
    </span>
  );
}

/** Step 2 on iPhone: the share sheet with «Aggiungi alla schermata Home», then «Aggiungi». */
/** One round action of the iOS share sheet (Copia, Segnalibri…), as in iOS 26. */
function SheetAction({ label, icon, lit = false }: { label: string; icon: ReactNode; lit?: boolean }) {
  const circle = "flex h-9 w-9 items-center justify-center rounded-full bg-[#241833] text-[14px]";
  return (
    <span className="flex w-[52px] flex-col items-center gap-1 text-center">
      {lit ? (
        <Tap className="rounded-full">
          <span className={`${circle} bg-vv-violet/25`}>{icon}</span>
        </Tap>
      ) : (
        <span className={`${circle} text-vv-text2`}>{icon}</span>
      )}
      <span className={`text-[8px] leading-tight ${lit ? "font-semibold text-vv-text" : "text-vv-text2"}`}>{label}</span>
    </span>
  );
}

/** iOS step 2: the bottom row of the share sheet, with «Visualizza altro» lit. */
export function IosMoreFigure() {
  return (
    <Crop side="bottom" height={190}>
      <Phone>
        <div className="-mx-2.5 mt-auto flex flex-col gap-2.5 rounded-t-2xl border-t border-vv-violet/40 bg-vv-card px-2.5 pb-4 pt-3 shadow-[0_-8px_24px_rgb(0_0_0/0.5)] motion-safe:animate-[vv-sheet-up_400ms_ease-out_both]">
          <span className="flex justify-between opacity-60">
            {["#3a2a4f", "#2c1f3d", "#3a2a4f", "#2c1f3d"].map((c, i) => (
              <span key={i} className="flex w-[52px] flex-col items-center gap-1">
                <span className="h-9 w-9 rounded-[10px]" style={{ background: c }} />
                <span className="h-1.5 w-8 rounded-full bg-[#2c1f3d]" />
              </span>
            ))}
          </span>
          <span className="h-px bg-[#2c1f3d]" />
          <span className="flex items-start justify-between">
            <SheetAction label="Copia" icon="⧉" />
            <SheetAction label="Segnalibri" icon="☆" />
            <SheetAction label="Elenco di lettura" icon="○○" />
            <SheetAction label="Visualizza altro" icon="⌄" lit />
          </span>
        </div>
      </Phone>
    </Crop>
  );
}

export function IosAddFigure() {
  return (
    <Crop side="bottom" height={250}>
      <Phone>
        <div className="-mx-2.5 mt-auto flex flex-col gap-1 rounded-t-2xl border-t border-vv-violet/40 bg-vv-card px-2.5 pb-3 pt-2.5 shadow-[0_-8px_24px_rgb(0_0_0/0.5)] motion-safe:animate-[vv-sheet-up_400ms_ease-out_both]">
          <span className="flex items-center justify-between rounded-lg bg-[#241833] px-2 py-1.5 text-[10px]">
            <span className="text-vv-text2">Annulla</span>
            <span className="font-semibold text-vv-text">Aggiungi a Home</span>
            <Tap className="px-1.5 py-0.5 font-semibold">Aggiungi</Tap>
          </span>
          <span className="my-1 h-px bg-[#2c1f3d]" />
          <SheetRow label="Copia" icon="⧉" />
          <SheetRow label="Aggiungi ai preferiti" icon="☆" />
          <SheetRow label="Aggiungi alla schermata Home" icon={<span className="rounded-[3px] border border-current px-0.5 text-[9px] leading-none">+</span>} lit />
          <SheetRow label="Stampa" icon="⎙" />
        </div>
      </Phone>
    </Crop>
  );
}

const HOME_APPS = ["#3a2a4f", "#2c1f3d", "#3a2a4f", "#2c1f3d", "#2c1f3d", "#3a2a4f", "VV18", "#3a2a4f"];

/** Last step everywhere: the home screen, with the VV18 icon lit. */
export function HomeIconFigure() {
  return (
    <Crop side="top" height={170}>
      <Phone>
        <div className="grid grid-cols-4 gap-x-3 gap-y-2.5 px-2 pt-3">
          {HOME_APPS.map((app, i) =>
            app === "VV18" ? (
              <span key={i} className="flex flex-col items-center gap-1">
                <Tap className="rounded-[11px]">
                  <AppIcon size={42} />
                </Tap>
                <span className="text-[9px] font-semibold text-vv-text">VV18</span>
              </span>
            ) : (
              <span key={i} className="flex flex-col items-center gap-1 opacity-60">
                <span className="h-[42px] w-[42px] rounded-[11px]" style={{ background: app }} />
                <span className="h-1.5 w-7 rounded-full bg-[#2c1f3d]" />
              </span>
            ),
          )}
        </div>
      </Phone>
    </Crop>
  );
}

/** Android Chrome, step 1: the ⋮ menu at the right of the address bar. */
export function AndroidMenuFigure() {
  return (
    <Crop side="top" height={150}>
      <Phone>
        <span className="-mx-1 mt-1 flex items-center gap-1.5">
          <AddressPill className="flex-1" />
          <Tap className="h-8 w-7">
            <MenuDotsIcon size={18} />
          </Tap>
        </span>
        <PageBehind />
      </Phone>
    </Crop>
  );
}

/** Other Android browsers: the menu is ⋮ at the top or ≡ at the bottom. */
export function AndroidGenericMenuFigure() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-6 py-2">
      <span className="flex flex-col items-center gap-2">
        <Tap className="h-12 w-12 bg-vv-card">
          <MenuDotsIcon size={24} />
        </Tap>
        <span className="font-vv-mono text-[10px] tracking-[1.5px] text-vv-text2">IN ALTO</span>
      </span>
      <span className="text-sm text-vv-text2">o</span>
      <span className="flex flex-col items-center gap-2">
        <Tap className="h-12 w-12 bg-vv-card">
          <MenuLinesIcon size={24} />
        </Tap>
        <span className="font-vv-mono text-[10px] tracking-[1.5px] text-vv-text2">IN BASSO</span>
      </span>
    </div>
  );
}

/** Android, step 2: the open menu, with «Aggiungi a schermata Home» (or «Installa app») lit. */
export function AndroidAddFigure() {
  return (
    <Crop side="top" height={210}>
      <Phone>
        <div className="relative">
          <span className="-mx-1 mt-1 flex items-center gap-1.5 opacity-50">
            <AddressPill className="flex-1" />
            <span className="flex h-8 w-7 items-center justify-center text-vv-text2">
              <MenuDotsIcon size={18} />
            </span>
          </span>
          <div className="absolute -right-1 top-0 z-10 flex w-[200px] flex-col gap-0.5 rounded-xl border border-[#3a2a4f] bg-vv-card p-1.5 shadow-[0_8px_24px_rgb(0_0_0/0.6)] motion-safe:animate-[vv-fade-in_300ms_ease-out_both]">
            {["Nuova scheda", "Cronologia", "Condividi…"].map((t) => (
              <span key={t} className="px-2 py-1.5 text-[11px] text-vv-text2">
                {t}
              </span>
            ))}
            <span className={`whitespace-nowrap rounded-lg bg-vv-violet/20 px-2 py-1.5 text-[11px] font-semibold text-vv-text ${GLOW}`}>
              Aggiungi a schermata Home
            </span>
            <span className="px-2 py-1.5 text-[11px] text-vv-text2">Impostazioni</span>
          </div>
        </div>
      </Phone>
    </Crop>
  );
}

/** iPhone in another browser or app: the link goes into Safari's address bar. */
export function OpenInSafariFigure() {
  return (
    <Crop side="bottom" height={150}>
      <Phone>
        <PageBehind />
        <div className="-mx-2.5 mt-auto flex flex-col gap-2 border-t border-[#2c1f3d] bg-[#120b1c] px-2.5 pb-3 pt-2">
          <span className={`self-center rounded-lg bg-vv-card px-3 py-1.5 text-[11px] font-semibold text-vv-text ${GLOW}`}>
            Incolla e vai
          </span>
          <span className="flex h-8 items-center rounded-xl border border-vv-violet bg-[#241833] px-2.5 text-[11px] text-vv-text2">
            Cerca o inserisci sito web
            <span className="ml-0.5 h-3.5 w-px bg-vv-lilac" />
          </span>
        </div>
      </Phone>
    </Crop>
  );
}

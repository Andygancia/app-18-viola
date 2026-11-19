import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { Podium } from "@/components/vv/Podium";
import { guestTabs } from "@/components/vv/TabBar";
import {
  IconBell,
  IconChevron,
  IconClock,
  IconFace,
  IconGear,
  IconLock,
  IconMotion,
  IconMusic,
  IconPhoto,
  IconSound,
} from "@/components/vv/icons";
import type { LeaderboardRow } from "@/lib/leaderboard";

/*
 * Drawn mock-ups of the guest screens for the tutorial's "giro dell'app", one per tour step.
 * Fake data only and no live components: the real ones fetch, play sounds or open modal
 * dialogs. Every figure is decorative (aria-hidden): the step's title and text say it all.
 * Animations are motion-safe only, so "Animazioni ridotte" leaves a still picture.
 */

export const GLOW = "ring-2 ring-vv-violet shadow-[0_0_16px_rgb(168_85_247/0.7)]";

/** A phone in VV18 style; `tab` lights one of the real tab bar entries at the bottom. */
export function Phone({ children, tab, alarm = false }: { children: ReactNode; tab?: string; alarm?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto flex h-[370px] w-[250px] shrink-0 flex-col overflow-hidden rounded-[30px] border-[3px] bg-vv-bg ${
        alarm
          ? "border-vv-fuchsia/70 shadow-[0_0_34px_rgb(240_77_187/0.45)]"
          : "border-[#3a2a4f] shadow-[0_0_30px_rgb(168_85_247/0.18)]"
      }`}
    >
      <span className="mx-auto mt-1.5 h-1.5 w-14 shrink-0 rounded-full bg-[#2c1f3d]" />
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 px-2.5 pt-2">{children}</div>
      {tab && <Tabs active={tab} />}
    </div>
  );
}

/** The guest tab bar, drawn small, with the real labels and icons. */
function Tabs({ active, className = "" }: { active: string; className?: string }) {
  return (
    <div className={`flex h-11 shrink-0 border-t border-[#2c1f3d] bg-[#120b1c] ${className}`}>
      {guestTabs(true).map((t) => (
        <span
          key={t.href}
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-medium ${
            t.label === active ? "text-vv-violet" : "text-vv-text2"
          }`}
        >
          <span className="flex h-4 scale-90 items-center">{t.icon}</span>
          {t.label}
        </span>
      ))}
    </div>
  );
}

/** The guest header: logo, avatar with name (and points), bell, gear. `glow` lights a part. */
function Header({ points, glow, unread = 0 }: { points?: number; glow?: "points" | "gear"; unread?: number }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-1.5">
      <span className="vv-logo text-sm">VV18</span>
      <div className="flex min-w-0 items-center gap-1">
        <Avatar url={null} name="Luca" tone="vv" />
        <span
          className={`whitespace-nowrap rounded-md px-1 text-[10px] text-vv-text2 ${glow === "points" ? GLOW : ""}`}
        >
          LUCA
          {points !== undefined && (
            <>
              {" • "}
              <span className="font-display font-bold text-vv-lilac">{points} PT</span>
            </>
          )}
        </span>
        <span
          className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#3a2a4f] text-vv-lilac ${glow === "points" ? GLOW : ""}`}
        >
          <IconBell size={13} />
          {unread > 0 && (
            <span className="absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-vv-violet px-0.5 text-center font-vv-mono text-[9px] leading-4 text-white">
              {unread}
            </span>
          )}
        </span>
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-vv-lilac ${
            glow === "gear" ? `border-vv-violet ${GLOW}` : "border-[#3a2a4f]"
          }`}
        >
          <IconGear size={13} />
        </span>
      </div>
    </div>
  );
}

/** "PRIMA" / "POI" divider between two moments of the same screen. */
export function Moment({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 font-vv-mono text-[9px] tracking-[2px] text-vv-lilac">
      <span className="h-px flex-1 bg-vv-violet/30" />
      {children}
      <span className="h-px flex-1 bg-vv-violet/30" />
    </p>
  );
}

export function Card({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-[#2c1f3d] bg-vv-card p-2.5 ${className}`}>{children}</div>;
}

/** A fake button: looks like the app's, but is not a control. */
export function FakeButton({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`flex min-h-8 items-center justify-center rounded-lg bg-vv-violet px-3 text-[11px] font-semibold tracking-[1px] text-white ${className}`}
    >
      {children}
    </span>
  );
}

/** 1. Home: before the missions the signal and the songs, then the timer and the active mission. */
export function HomeFigure() {
  return (
    <Phone tab="Home">
      <Header />
      <Moment>PRIMA</Moment>
      <Card className="text-center">
        <span className="mx-auto mb-1.5 block h-6 w-6 rounded-full border-2 border-vv-violet shadow-[0_0_0_5px_rgb(168_85_247/0.12)] motion-safe:animate-[vv-pulse_2.4s_ease-in-out_infinite]" />
        <p className="font-display text-[12px] font-bold tracking-wide text-vv-text">SEGNALE IN ARRIVO...</p>
      </Card>
      <Card className="flex items-center gap-2 py-2 text-[11px] text-vv-text">
        <IconMusic size={13} className="text-vv-lilac" />
        <span className="flex-1">Proponi una canzone</span>
        <span className="font-vv-mono text-vv-text2">1/3</span>
      </Card>
      <Moment>POI</Moment>
      <div
        className={`flex items-center justify-between rounded-lg border border-vv-violet bg-vv-card2 px-2.5 py-1.5 font-vv-mono text-[10px] tracking-[1.5px] text-vv-text ${GLOW}`}
      >
        <span>MISSIONE ATTIVA</span>
        <span className="tabular-nums">04:12</span>
      </div>
      <Card className="border-vv-violet/60 py-2">
        <p className="font-vv-mono text-[9px] tracking-[1.5px] text-vv-violet">MISSIONE PERSONALE</p>
        <p className="font-display text-[12px] font-bold text-vv-text">Brinda con tre sconosciuti</p>
      </Card>
    </Phone>
  );
}

/** 2. Mission alarm: the whole screen lights up, with sound and vibration. */
export function AlarmFigure() {
  return (
    <div aria-hidden="true" className="relative mx-auto">
      <Phone alarm>
        <div className="-mx-2.5 -mt-2 flex flex-1 flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_30%,rgb(240_77_187/0.3),transparent_65%)] px-3 text-center">
          <p className="font-vv-mono text-[9px] tracking-[2px] text-vv-fuchsia">NUOVO SEGNALE</p>
          <p className="mt-2 font-display text-lg font-bold tracking-[2px] text-vv-fuchsia [text-shadow:0_0_14px_rgb(240_77_187/0.8)] motion-safe:animate-[vv-alarm-glitch_450ms_steps(8,end)_both]">
            ALLARME MISSIONE
          </p>
          <p className="mt-1 font-display text-[40px] font-bold leading-none tabular-nums text-vv-text">05:00</p>
          <p className="mt-1 font-vv-mono text-[9px] tracking-[2px] text-vv-text2">TEMPO RIMANENTE</p>
          <div className="mt-3 w-full rounded-xl border border-vv-fuchsia bg-vv-card p-2.5 text-left">
            <p className="font-display text-[13px] font-bold text-vv-text">Fai ridere il DJ</p>
            <p className="mt-1 flex justify-between text-[10px]">
              <span className="font-display font-bold text-vv-fuchsia">+30 PT</span>
              <span className="text-vv-text2">Prova: foto</span>
            </p>
          </div>
          <FakeButton className="mt-3 w-full bg-vv-fuchsia shadow-[0_0_14px_rgb(240_77_187/0.5)]">
            VEDI MISSIONE
          </FakeButton>
        </div>
      </Phone>
      <span className="absolute -left-7 top-16 flex h-9 w-9 items-center justify-center rounded-full border border-vv-fuchsia/60 bg-vv-card text-vv-fuchsia">
        <IconSound size={18} />
      </span>
      <span className="absolute -right-7 top-28 flex h-9 w-9 items-center justify-center rounded-full border border-vv-fuchsia/60 bg-vv-card font-vv-mono text-[11px] text-vv-fuchsia">
        )))
      </span>
    </div>
  );
}

function MissionRow({
  kind,
  title,
  extra,
  meta,
  accent = "violet",
}: {
  kind: string;
  title: string;
  extra?: string;
  meta: ReactNode;
  accent?: "violet" | "fuchsia" | "warn";
}) {
  const look = {
    violet: ["border-vv-violet/70", "text-vv-violet"],
    fuchsia: ["border-vv-fuchsia/60", "text-vv-fuchsia"],
    warn: ["border-vv-warn/70", "text-vv-violet"],
  }[accent];
  return (
    <div className={`flex items-center gap-2 rounded-xl border bg-vv-card px-2.5 py-1.5 ${look[0]}`}>
      <span className="min-w-0 flex-1">
        <span className={`block font-vv-mono text-[8px] tracking-[1.5px] ${look[1]}`}>
          {kind}
          {extra && ` · ${extra}`}
        </span>
        <span className="block truncate font-display text-[12px] font-bold text-vv-text">{title}</span>
        <span className="flex items-center gap-2 font-vv-mono text-[9px]">{meta}</span>
      </span>
      <IconChevron size={12} className="shrink-0 text-vv-text2" />
    </div>
  );
}

/** 3. Missions: filters, team and duel cards, the proof (photo or text) and the review. */
export function MissionsFigure() {
  return (
    <Phone tab="Missioni">
      <p className="font-display text-[13px] font-bold tracking-[1px] text-vv-text">LE TUE MISSIONI</p>
      <div className="flex gap-1">
        {["ATTIVE 2", "IN REVISIONE 1", "ARCHIVIO 0"].map((c, i) => (
          <span
            key={c}
            className={`flex-1 rounded-md border py-1 text-center font-vv-mono text-[7px] tracking-[0.5px] ${
              i === 0 ? "border-vv-violet bg-vv-violet/15 text-vv-text" : "border-vv-violet/25 text-vv-text2"
            }`}
          >
            {c}
          </span>
        ))}
      </div>
      <MissionRow
        kind="SQUADRA"
        title="Foto di gruppo in pista"
        accent="fuchsia"
        meta={<span className="font-display font-bold text-vv-lilac">+40 PT</span>}
      />
      <MissionRow
        kind="DUELLO"
        extra="CONTRO GIULIA"
        title="Canta il ritornello"
        meta={
          <>
            <span className="flex items-center gap-1 text-vv-text">
              <IconClock size={10} />
              02:30
            </span>
            <span className="font-display font-bold text-vv-lilac">+50 PT</span>
          </>
        }
      />
      <div className={`flex gap-1.5 rounded-xl bg-vv-card p-2 ${GLOW}`}>
        <FakeButton className="flex-1 text-[10px]">SCATTA LA PROVA</FakeButton>
        <span className="flex min-h-8 items-center rounded-lg border border-vv-violet/40 px-2 text-[10px] text-vv-lilac">
          o testo
        </span>
      </div>
      <MissionRow
        kind="MISSIONE PERSONALE"
        title="Selfie con l'host"
        accent="warn"
        meta={
          <span className="flex items-center gap-1 text-vv-warn">
            <IconClock size={10} />
            IN REVISIONE
          </span>
        }
      />
    </Phone>
  );
}

/** 4. Malus tab: report someone, your own malus and "Contesta". */
export function MalusFigure() {
  return (
    <Phone tab="Malus">
      <Card className="flex flex-col gap-1.5">
        <p className="vv-label text-[10px]">Segnala</p>
        <p className="text-[10px] text-vv-text2">Chi ha infranto la regola?</p>
        {[
          ["Giulia", false],
          ["Marco", true],
        ].map(([name, on]) => (
          <span
            key={name as string}
            className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-[11px] text-vv-text ${
              on ? `border-vv-violet bg-vv-violet/20 ${GLOW}` : "border-[#2c1f3d]"
            }`}
          >
            <Avatar url={null} name={name as string} tone="vv" />
            {name}
          </span>
        ))}
        <FakeButton>Segnala</FakeButton>
      </Card>
      <Card className="flex flex-col gap-1">
        <p className="vv-label text-[10px]">I miei malus</p>
        <p className="flex justify-between text-[12px] font-medium text-vv-text">
          Telefono a tavola
          <span className="font-vv-mono font-semibold text-vv-ko">−10</span>
        </p>
        <p className="font-vv-mono text-[9px] text-vv-text2">22:41 · Valido</p>
        <span className={`self-start rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-vv-lilac underline ${GLOW}`}>
          Contesta
        </span>
      </Card>
    </Phone>
  );
}

const FAKE_ROWS: LeaderboardRow[] = [
  { user_id: "1", display_name: "Giulia", nickname: null, avatar_path: null, avatar_url: null, points: 180, completed: 6 },
  { user_id: "2", display_name: "Luca", nickname: null, avatar_path: null, avatar_url: null, points: 150, completed: 5 },
  { user_id: "3", display_name: "Marco", nickname: null, avatar_path: null, avatar_url: null, points: 120, completed: 4 },
];

/** 5. Leaderboard: locked all evening, then revealed from last to first. */
export function LeaderboardFigure() {
  return (
    <Phone tab="Classifica">
      <Moment>PRIMA</Moment>
      <Card className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-vv-violet/50 text-vv-lilac">
          <IconLock size={16} />
        </span>
        <span>
          <span className="block font-display text-[12px] font-bold tracking-wide text-vv-text">CLASSIFICA BLOCCATA</span>
          <span className="block text-[9px] text-vv-text2">Svelata alla fine della serata</span>
        </span>
      </Card>
      <Moment>POI</Moment>
      <div className="pointer-events-none pt-1">
        <Podium rows={FAKE_ROWS} currentUserId="2" />
      </div>
    </Phone>
  );
}

/** 6. Points and notices: points in the header, the BONUS pop-up, the bell. */
export function PointsFigure() {
  return (
    <Phone tab="Home">
      <Header points={120} glow="points" unread={2} />
      <div className="relative flex flex-1 flex-col gap-2">
        <Card className="h-16 opacity-40" />
        <Card className="h-24 opacity-40" />
        <Card className="h-16 opacity-40" />
        <div className="absolute inset-x-1 top-1/2 flex -translate-y-1/2 flex-col items-center rounded-2xl border border-vv-violet/50 bg-vv-bg bg-[radial-gradient(circle,rgb(168_85_247/0.4),transparent_70%)] py-7 text-center shadow-[0_0_30px_rgb(168_85_247/0.45)] motion-safe:animate-[vv-fade-in_400ms_ease-out_both]">
          <p className="font-vv-mono text-[10px] tracking-widest text-vv-lilac">BONUS</p>
          <p className="mt-1.5 font-display text-[26px] font-bold leading-tight text-vv-text">+20 PUNTI</p>
        </div>
      </div>
    </Phone>
  );
}

function SettingRow({ icon, label, value }: { icon: ReactNode; label: string; value?: ReactNode }) {
  return (
    <span className="flex items-center gap-2 border-b border-[#2c1f3d] py-1 text-[11px] text-vv-text">
      <span className="flex w-4 justify-center text-vv-lilac">{icon}</span>
      <span className="flex-1">{label}</span>
      {value ?? (
        <span className="h-3.5 w-6 rounded-full bg-[#3a2a4f] p-0.5">
          <span className="block h-2.5 w-2.5 rounded-full bg-vv-text2" />
        </span>
      )}
    </span>
  );
}

/** 7. Settings: the gear opens the sheet with nickname, photo, bonus points and the switches. */
export function SettingsFigure() {
  const link = (text: string) => <span className="text-[10px] text-vv-text2">{text} ›</span>;
  return (
    <Phone>
      <Header glow="gear" />
      <div className="-mx-2.5 mt-auto flex flex-col rounded-t-2xl border-t border-vv-violet/40 bg-vv-card px-3 pb-2 pt-2 shadow-[0_-8px_24px_rgb(0_0_0/0.5)] motion-safe:animate-[vv-sheet-up_400ms_ease-out_both]">
        <p className="vv-label mb-1 text-[10px]">IMPOSTAZIONI</p>
        <SettingRow icon={<span className="text-[12px]">✎</span>} label="Soprannome" value={link("Luca")} />
        <SettingRow icon={<IconPhoto size={12} />} label="Foto profilo" value={link("Cambia")} />
        <SettingRow icon={<span className="text-[12px]">★</span>} label="Punti bonus" value={link("Leggi")} />
        <SettingRow icon={<IconBell size={12} />} label="Notifiche" />
        <SettingRow icon={<IconFace size={12} />} label="Face ID" />
        <SettingRow icon={<IconSound size={12} />} label="Audio" />
        <SettingRow icon={<IconMotion size={12} />} label="Animazioni ridotte" />
      </div>
    </Phone>
  );
}

/** One tab's content inside the swipe figure. */
function SwipePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-1/2 shrink-0 flex-col gap-2 px-2.5 pt-1">
      <p className="font-display text-[13px] font-bold tracking-[1px] text-vv-text">{title}</p>
      {children}
    </div>
  );
}

/**
 * 8. Swipe between tabs: the screen slides from Home to Missioni and back, the finger follows.
 * Still under reduced motion: Home with the next tab peeking, the finger and the arrows.
 */
export function SwipeFigure() {
  const ANIM = "motion-safe:animate-[vv-tour-swipe_3.2s_ease-in-out_infinite]";
  return (
    <div aria-hidden="true" className="relative mx-auto">
      <div className="relative mx-auto flex h-[370px] w-[250px] flex-col overflow-hidden rounded-[30px] border-[3px] border-[#3a2a4f] bg-vv-bg shadow-[0_0_30px_rgb(168_85_247/0.18)]">
        <span className="mx-auto mt-1.5 h-1.5 w-14 shrink-0 rounded-full bg-[#2c1f3d]" />
        <div className="relative min-h-0 flex-1 overflow-hidden pt-2">
          {/* Still: 12% of Missioni peeks in on the right; animated: slides fully across. */}
          <div className={`flex w-[200%] -translate-x-[6%] ${ANIM}`}>
            <SwipePanel title="HOME">
              <Card className="h-20" />
              <Card className="h-12" />
              <Card className="h-12" />
            </SwipePanel>
            <SwipePanel title="MISSIONI">
              <Card className="h-12 border-vv-violet/60" />
              <Card className="h-12 border-vv-fuchsia/50" />
              <Card className="h-12" />
            </SwipePanel>
          </div>
          <span className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-between px-1.5 text-2xl text-vv-lilac/80">
            <span>‹</span>
            <span>›</span>
          </span>
          <span className="absolute left-[55%] top-[45%] h-10 w-10 rounded-full border-2 border-white/70 bg-white/25 shadow-[0_0_16px_rgb(216_180_254/0.6)] motion-safe:animate-[vv-tour-finger_3.2s_ease-in-out_infinite]" />
        </div>
        <Tabs active="" />
        <span className="absolute bottom-[44px] left-0 h-0.5 w-1/4 bg-vv-violet shadow-[0_0_8px_rgb(168_85_247/0.8)] motion-safe:animate-[vv-tour-tab_3.2s_ease-in-out_infinite]" />
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import { Card, GLOW, Moment, Phone } from "../figures";

/*
 * The three screens of the staff ("accesso") path, drawn like the guest tour: fake data and
 * decorative figures (aria-hidden). Same layout as TourStep: kicker, title, text, phone.
 */

type AccessStepId = "acc-qr" | "acc-presenti" | "acc-navetta";

/** The driver tab bar, drawn small, with one entry lit. */
function AccessTabs({ active }: { active: "QR" | "Presenti" }) {
  return (
    <div className="flex h-11 shrink-0 border-t border-[#2c1f3d] bg-[#120b1c]">
      {(["QR", "Presenti"] as const).map((l) => (
        <span
          key={l}
          className={`flex flex-1 items-center justify-center text-[10px] font-medium ${
            l === active ? "text-vv-violet" : "text-vv-text2"
          }`}
        >
          {l}
        </span>
      ))}
    </div>
  );
}

/** A phone with the driver tab bar inside it. */
function AccessPhone({ tab, children }: { tab: "QR" | "Presenti"; children: ReactNode }) {
  return (
    <Phone>
      {children}
      <div className="-mx-2.5 mt-auto">
        <AccessTabs active={tab} />
      </div>
    </Phone>
  );
}

/** A fake QR: a deterministic grid of squares with the three corner finders. */
function FakeQr() {
  const N = 11;
  const finder = (r: number, c: number) =>
    (r < 3 || r >= N - 3) && (c < 3 || c >= N - 3) && !(r >= N - 3 && c >= N - 3);
  return (
    <div className={`mx-auto w-28 rounded-xl bg-white p-2 ${GLOW}`}>
      <div className="grid grid-cols-[repeat(11,1fr)] gap-px">
        {Array.from({ length: N * N }, (_, i) => {
          const r = Math.floor(i / N);
          const c = i % N;
          const on = finder(r, c) ? (r % 2 === 0 || c % 2 === 0 || (r === 1 && c === 1)) : (r * 7 + c * 3 + r * c) % 3 === 0;
          return <span key={i} className={`aspect-square ${on ? "bg-[#120b1c]" : "bg-transparent"}`} />;
        })}
      </div>
    </div>
  );
}

function QrFigure() {
  return (
    <AccessPhone tab="QR">
      <span className="vv-logo text-center text-sm">VV18</span>
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        <FakeQr />
        <p className="font-display text-[12px] font-bold text-vv-text">Scansiona per entrare</p>
      </div>
    </AccessPhone>
  );
}

function Row({ name, dot }: { name: string; dot: "bg-vv-ok" | "bg-vv-warn" }) {
  return (
    <Card className="flex items-center gap-2 py-1.5 text-[11px] text-vv-text">
      <span className={`size-2 shrink-0 rounded-full ${dot}`} />
      {name}
    </Card>
  );
}

function PresentiFigure() {
  return (
    <AccessPhone tab="Presenti">
      <span className="vv-logo text-sm">VV18</span>
      <p className="font-vv-mono text-[9px] tracking-widest text-vv-text">ANDATA · 2 PRESENTI · 1 NON ANCORA</p>
      <Moment>NON ANCORA ARRIVATI</Moment>
      <Row name="Giulia" dot="bg-vv-warn" />
      <Moment>PRESENTI</Moment>
      <Row name="Luca" dot="bg-vv-ok" />
      <Row name="Marta" dot="bg-vv-ok" />
    </AccessPhone>
  );
}

function NavettaFigure() {
  return (
    <AccessPhone tab="Presenti">
      <span className="vv-logo text-sm">VV18</span>
      <p className="font-vv-mono text-[9px] tracking-widest text-vv-text">RITORNO · TOCCA CHI SALE</p>
      <Moment>DA IMBARCARE</Moment>
      <Card className={`flex items-center gap-2 py-1.5 text-[11px] text-vv-text ${GLOW}`}>
        <span className="size-2 shrink-0 rounded-full bg-vv-warn" />
        <span className="flex-1">Giulia</span>
        <span className="font-vv-mono text-[9px] text-vv-lilac">TOCCA</span>
      </Card>
      <Row name="Paolo" dot="bg-vv-warn" />
      <Moment>A BORDO</Moment>
      <Row name="Luca" dot="bg-vv-ok" />
    </AccessPhone>
  );
}

const ACCESS: Record<AccessStepId, { title: string; text: string; Figure: () => ReactNode }> = {
  "acc-qr": {
    title: "Il QR d'ingresso",
    text: "Gli ospiti lo inquadrano per entrare. Lo schermo resta acceso: tienilo visibile.",
    Figure: QrFigure,
  },
  "acc-presenti": {
    title: "Presenti",
    text: "All'andata vedi chi è arrivato col QR e chi manca. È solo da guardare, si aggiorna da solo.",
    Figure: PresentiFigure,
  },
  "acc-navetta": {
    title: "La navetta di ritorno",
    text: "Al ritorno tocca il nome di ogni ospite quando sale: sparisce dai non ancora a bordo.",
    Figure: NavettaFigure,
  },
};

export function AccessStep({ id }: { id: AccessStepId }) {
  const { title, text, Figure } = ACCESS[id];
  return (
    <div className="flex flex-1 flex-col gap-2">
      <p className="vv-label">Per lo staff</p>
      <h1 className="font-display text-2xl font-bold text-vv-text">{title}</h1>
      <p className="text-[15px] leading-snug text-vv-text2">{text}</p>
      <div className="flex flex-1 items-center justify-center pt-2">
        <Figure />
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import type { GuestDetail } from "@/lib/guests/detail";
import { missionCardLabel } from "@/lib/guests/detail";
import { formatMalusPoints, malusPenaltyText, malusStatusLabel } from "@/lib/malus/notice";
import { OUTCOME_TEXT } from "@/lib/missions/detail";
import type { MissionCard } from "@/lib/missions/load";
import { Empty, Section } from "./Section";
import { PhotoGrid } from "./PhotoGrid";

const fmt = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

type Slots = { actions?: ReactNode };

function Pill({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <li className={`rounded-full border px-3 py-1 text-sm ${on ? "border-green-300 bg-green-50 text-green-900" : "border-zinc-300 bg-zinc-50 text-zinc-700"}`}>
      {children}
    </li>
  );
}

export function ProfileSection({ d, actions }: { d: GuestDetail } & Slots) {
  return (
    <Section title="Profilo" actions={actions}>
      <div className="flex items-center gap-3">
        {d.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.avatarUrl} alt="" className="h-14 w-14 rounded-full border border-zinc-200 object-cover" />
        ) : null}
        <div className="min-w-0">
          <p className="break-words text-xl font-bold">{d.label}</p>
          <p className="break-words text-sm text-zinc-600">
            {d.displayName}
            {d.nickname ? ` · ${d.nickname}` : ""} · <span className="font-mono">{d.loginName}</span>
            {d.pin ? <> · PIN <span className="font-mono">{d.pin}</span></> : null}
          </p>
        </div>
      </div>
      <ul className="flex flex-wrap gap-2">
        <Pill on={d.checkedInAt !== null}>
          {d.checkedInAt ? `Arrivato alle ${fmt.format(new Date(d.checkedInAt))}` : "Non ancora arrivato"}
        </Pill>
        <Pill on={d.rulesAcceptedAt !== null}>{d.rulesAcceptedAt ? "Regole lette" : "Regole non lette"}</Pill>
        <Pill on={!d.disabled}>{d.disabled ? "Account disabilitato" : "Account attivo"}</Pill>
        <Pill on={d.faceId}>{d.faceId ? "Face ID attivo" : "Face ID non attivo"}</Pill>
        <Pill on={d.pushEnabled}>{d.pushEnabled ? "Notifiche attive" : "Notifiche non attive"}</Pill>
      </ul>
    </Section>
  );
}

export function PointsSection({ d, actions, renderBonusActions, renderMalusActions }: { d: GuestDetail; renderBonusActions?: (b: GuestDetail["bonuses"][number]) => ReactNode; renderMalusActions?: (m: GuestDetail["malus"][number]) => ReactNode } & Slots) {
  const { total, rank, missions, bonus, malus } = d.points;
  return (
    <Section title="Punti" actions={actions}>
      <p className="text-lg font-semibold">
        {total} punti{rank !== null ? ` · ${rank}° in classifica` : ""}
      </p>
      <p className="text-sm text-zinc-600">
        Missioni {missions} · Bonus {bonus} · Malus {malus > 0 ? formatMalusPoints(malus) : 0}
      </p>
      {d.bonuses.length === 0 ? (
        <Empty>Nessun bonus.</Empty>
      ) : (
        <ul className="divide-y divide-zinc-200 text-sm">
          {d.bonuses.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 py-1.5">
              <span>
                +{b.points} · {fmt.format(new Date(b.created_at))}
              </span>
              {renderBonusActions?.(b)}
            </li>
          ))}
        </ul>
      )}
      <h3 className="text-sm font-semibold text-zinc-700">Malus</h3>
      {d.malus.length === 0 && d.malusPenalties.length === 0 ? (
        <Empty>Nessun malus.</Empty>
      ) : (
        <ul className="divide-y divide-zinc-200 text-sm">
          {d.malus.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 break-words">
                {formatMalusPoints(m.points)} · {m.title}
                {m.note ? ` · ${m.note}` : ""} · {fmt.format(new Date(m.created_at))}{" "}
                <span className="text-zinc-500">({malusStatusLabel(m.status)})</span>
                {m.contest_note && (
                  <span className="block break-words">Nota della contestazione: {m.contest_note}</span>
                )}
              </span>
              {renderMalusActions?.(m)}
            </li>
          ))}
          {d.malusPenalties.map((p) => (
            <li key={`p${p.id}`} className="py-1.5">
              <span className="min-w-0 break-words">
                {malusPenaltyText(p)} · {fmt.format(new Date(p.created_at))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function TeamSection({ d, actions }: { d: GuestDetail } & Slots) {
  return (
    <Section title="Squadra" actions={actions}>
      {d.team ? (
        <>
          <p className="font-semibold">{d.team.name}</p>
          {d.team.teammates.length > 0 && <p className="break-words text-sm text-zinc-600">{d.team.teammates.join(", ")}</p>}
        </>
      ) : (
        <Empty>Nessuna squadra</Empty>
      )}
      {d.phase !== "arrival" && <Empty>Le squadre si cambiano solo prima del gioco.</Empty>}
    </Section>
  );
}

const KINDS: { key: "individual" | "specific" | "group" | "duel"; title: string }[] = [
  { key: "individual", title: "Individuali" },
  { key: "specific", title: "Speciali" },
  { key: "group", title: "Di squadra" },
  { key: "duel", title: "Duelli" },
];

const STATUS_STYLE: Record<string, string> = {
  "Da fare": "bg-zinc-100 text-zinc-800",
  "In attesa": "bg-amber-100 text-amber-900",
  Approvata: "bg-green-100 text-green-900",
  Rifiutata: "bg-red-100 text-red-900",
  Scaduta: "bg-zinc-200 text-zinc-700",
  "Duello vinto": "bg-green-100 text-green-900",
  "Duello perso": "bg-red-100 text-red-900",
};

export function MissionsSection({ d, now, renderActions }: { d: GuestDetail; now: Date; renderActions?: (m: MissionCard) => ReactNode }) {
  const groups = KINDS.map((k) => ({ ...k, cards: d.missions[k.key] })).filter((g) => g.cards.length > 0);
  return (
    <Section title="Missioni">
      {groups.length === 0 ? (
        <Empty>Nessuna missione.</Empty>
      ) : (
        groups.map((g) => (
          <div key={g.key} className="space-y-1">
            <h3 className="text-sm font-semibold text-zinc-700">{g.title}</h3>
            <ul className="divide-y divide-zinc-200">
              {g.cards.map((m) => {
                const label =
                  m.duel?.outcome === "won"
                    ? OUTCOME_TEXT["duello-vinto"]
                    : m.duel?.outcome === "lost"
                      ? OUTCOME_TEXT["duello-perso"]
                      : missionCardLabel(m, now);
                return (
                  <li key={m.assignmentId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0 break-words">
                      {m.title} <span className="text-zinc-500">· {m.points} pt</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[label]}`}>{label}</span>
                      {renderActions?.(m)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </Section>
  );
}

const PHOTO_STATUS = { pending: "In attesa", approved: "Approvata", rejected: "Rifiutata" } as const;

export function PhotosSection({ d, renderActions }: { d: GuestDetail; renderActions?: (p: GuestDetail["photos"][number]) => ReactNode }) {
  const photos = d.photos.flatMap((p) =>
    p.url
      ? [{ id: p.submissionId, url: p.url, caption: p.missionTitle || "Foto", status: PHOTO_STATUS[p.status], actions: renderActions?.(p) }]
      : [],
  );
  return (
    <Section title="Foto">{photos.length === 0 ? <Empty>Nessuna foto.</Empty> : <PhotoGrid photos={photos} />}</Section>
  );
}

export function ShuttleSection({ d, actions }: { d: GuestDetail } & Slots) {
  const { out, back, boarded } = d.shuttle;
  return (
    <Section title="Navetta" actions={actions}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-zinc-600">Andata</dt>
        <dd>{out ? "Sì" : "No"}</dd>
        <dt className="text-zinc-600">Ritorno</dt>
        <dd>{back ? "Sì" : "No"}</dd>
        <dt className="text-zinc-600">Salito</dt>
        <dd>{boarded ? <span className="text-green-800">Sì</span> : "No"}</dd>
      </dl>
    </Section>
  );
}

export function SongsSection({ d }: { d: GuestDetail }) {
  return (
    <Section title="Canzoni">
      {d.songs.length === 0 ? (
        <Empty>Nessuna canzone.</Empty>
      ) : (
        <ul className="divide-y divide-zinc-200 text-sm">
          {d.songs.map((s) => (
            <li key={s.id} className="break-words py-1.5">
              {s.artist ? `${s.title} — ${s.artist}` : s.title}
              {s.played ? " (suonata)" : ""}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

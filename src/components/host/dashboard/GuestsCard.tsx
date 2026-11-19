import { Avatar } from "@/components/Avatar";
import { IconGroup } from "@/components/vv/icons";
import type { DashboardData } from "@/lib/host/dashboard";
import { percent, romeHHmm } from "@/lib/host/dashboard-view";
import { Bar, BigValue, Card } from "./Card";

/** Present / invited, rules read, and the last five arrivals. */
export function GuestsCard({ guests, unavailable }: { guests: DashboardData["guests"]; unavailable: boolean }) {
  return (
    <Card icon={IconGroup} title="Presenti" href="/host/guests" unavailable={unavailable}>
      <BigValue value={guests.present} suffix={`/ ${guests.total}`} />
      <Bar value={percent(guests.present, guests.total)} label="Invitati arrivati" />
      <p className="text-xs text-vv-text2">
        Regole lette: <span className="tabular-nums text-vv-text">{guests.rulesRead}</span>
      </p>
      {guests.recent.length > 0 ? (
        <ul className="flex flex-col gap-2 border-t border-vv-card2 pt-3">
          {guests.recent.map((g) => (
            <li key={g.id} className="flex items-center gap-2.5 text-sm">
              <Avatar url={g.avatarUrl} name={g.name} tone="vv" />
              <span className="min-w-0 flex-1 truncate text-vv-text">{g.name}</span>
              <time dateTime={g.checkedInAt} className="font-vv-mono text-xs tabular-nums text-vv-text2">
                {romeHHmm(g.checkedInAt)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-vv-card2 pt-3 text-sm text-vv-text2">Nessuno è ancora arrivato.</p>
      )}
    </Card>
  );
}

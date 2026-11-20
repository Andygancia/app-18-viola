import { MalusReviewButtons } from "@/components/host/guest-detail/Actions";
import { formatTime } from "@/lib/format/time";
import { contestOutcomeText } from "@/lib/malus/contests";
import type { MalusReportRow } from "@/lib/malus/manage";
import { formatMalusPoints } from "@/lib/malus/notice";
import { guestLabel } from "@/lib/profile/label";

/** One contested malus awaiting (or past) the host's decision. */
export function ContestCard({ row, decided }: { row: MalusReportRow; decided: boolean }) {
  const reporter = row.reporter_name === null ? "Host" : guestLabel(row.reporter_name, row.reporter_nickname);
  return (
    <li className="flex flex-col gap-2 hv-card p-3">
      <div>
        <p className="font-medium">
          {row.title} <span className="font-normal text-vv-text2">· {formatMalusPoints(row.points)} punti</span>
        </p>
        <p className="text-sm text-vv-text2">
          A: {guestLabel(row.target_name, row.target_nickname)} · Segnalato da: {reporter}
        </p>
      </div>
      {row.note && <p className="break-words text-sm">{row.note}</p>}
      {row.contested_at && <p className="text-sm text-vv-text2">Contestato alle {formatTime(row.contested_at)}</p>}
      {row.contest_note && <p className="break-words text-sm">Nota della contestazione: {row.contest_note}</p>}
      {decided ? (
        <p className="text-sm text-vv-text2">{contestOutcomeText(row)}</p>
      ) : (
        <MalusReviewButtons id={row.id} status="contested" />
      )}
    </li>
  );
}

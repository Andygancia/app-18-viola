import type { MalusType } from "@/lib/malus/manage";
import { formatMalusPoints } from "@/lib/malus/notice";

/** The list of malus and their cost, shown in the rules and on the Malus tab. */
export function MalusCatalog({ types }: { types: MalusType[] }) {
  if (types.length === 0) return null;
  return (
    <ul aria-label="Elenco dei malus" className="flex flex-col divide-y divide-[#2c1f3d]">
      {types.map((t) => (
        <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-[15px]">
          <span className="min-w-0 text-vv-text2">{t.title}</span>
          <span className="shrink-0 font-vv-mono font-semibold text-vv-ko">
            {formatMalusPoints(t.points)}
          </span>
        </li>
      ))}
    </ul>
  );
}

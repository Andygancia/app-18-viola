import { MalusCatalog } from "@/components/guest/MalusCatalog";
import type { MalusType } from "@/lib/malus/manage";

const HOW = [
  "Un altro invitato ti segnala.",
  "Ti arriva un pop-up con il malus.",
  "Se non è giusto, tocca «Contesta» e scrivi una nota.",
  "L'host decide.",
];

/** What a malus is, the catalog with the points it costs, and how a report works. */
export function MalusStep({ types }: { types: MalusType[] }) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl font-bold text-vv-text">I malus</h1>
      <p className="text-[15px] leading-relaxed text-vv-text2">
        Chi non rispetta le regole perde punti.
        {types.length > 0 ? " Ecco quanto costa ogni malus." : " L'elenco arriverà a breve: lo troverai nelle regole della Home."}
      </p>
      {types.length > 0 && (
        <div className="vv-card py-2">
          <MalusCatalog types={types} />
        </div>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="vv-label">Come funziona</h2>
        <ol className="flex flex-col gap-2">
          {HOW.map((line, i) => (
            <li key={i} className="flex items-start gap-3 text-[15px] text-vv-text2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-vv-violet/60 font-vv-mono text-xs text-vv-lilac">
                {i + 1}
              </span>
              {line}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

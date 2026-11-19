import { Sections, type InfoSection } from "@/components/guest/RulesCard";

/** The evening's rules: the same sections as Host · Info, scrolled vertically. */
export function RulesStep({ sections }: { sections: InfoSection[] }) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl font-bold text-vv-text">Regole della serata</h1>
      {sections.length > 0 ? (
        <Sections sections={sections} />
      ) : (
        <p className="text-[15px] leading-relaxed text-vv-text2">
          Le regole arriveranno a breve: le troverai sempre nella Home, nella scheda «Regole della serata».
        </p>
      )}
    </div>
  );
}

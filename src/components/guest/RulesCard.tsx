"use client";

import { useSafeTransition } from "@/lib/client/safe-action";
import { acceptRules } from "@/app/(guest)/home/actions";
import { ExpandCard } from "@/components/vv/ExpandCard";
import { MalusCatalog } from "@/components/guest/MalusCatalog";
import type { MalusType } from "@/lib/malus/manage";
import { IconCheck, IconRules } from "@/components/vv/icons";

export type InfoSection = {
  id: number;
  title: string | null;
  body: string | null;
  is_rule: boolean;
};

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n\s*\n/)
        .filter((p) => p.trim())
        .map((p, i) => (
          <p key={i} className="whitespace-pre-line text-[15px] leading-relaxed text-vv-text2">
            {p.trim()}
          </p>
        ))}
    </>
  );
}

/** The info sections (title + paragraphs), as in the rules card and the tutorial. */
export function Sections({ sections }: { sections: InfoSection[] }) {
  return (
    <div className="flex flex-col gap-4">
      {sections.map((s) => (
        <section key={s.id} className="flex flex-col gap-1">
          {s.title && <h3 className="font-display font-bold text-vv-text">{s.title}</h3>}
          {s.body && <Paragraphs text={s.body} />}
        </section>
      ))}
    </div>
  );
}

export function RulesCard({
  sections,
  accepted,
  collapsible = false,
  malusTypes = [],
}: {
  sections: InfoSection[];
  accepted: boolean;
  /** Missions phase: closed, read-only. Otherwise it opens by itself until the rules are accepted. */
  collapsible?: boolean;
  /** Malus catalog, listed under a "Malus" heading when not empty. */
  malusTypes?: MalusType[];
}) {
  const { pending, error, run } = useSafeTransition();

  return (
    <ExpandCard
      icon={<IconRules size={18} />}
      title="Regole della serata"
      defaultOpen={!collapsible && !accepted}
    >
      <Sections sections={sections} />
      {malusTypes.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="font-display font-bold text-vv-text">Malus</h3>
          <MalusCatalog types={malusTypes} />
        </section>
      )}
      {!collapsible &&
        (accepted ? (
          <p className="flex items-center gap-2 text-sm font-medium text-vv-ok">
            <IconCheck size={16} />
            Regole lette, grazie!
          </p>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                if (!(await acceptRules()).ok) throw new Error("rules not accepted");
              })
            }
            className="vv-btn w-full"
          >
            Ho letto le regole
          </button>
        ))}
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
    </ExpandCard>
  );
}

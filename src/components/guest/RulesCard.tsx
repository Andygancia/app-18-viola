"use client";

import { useSafeTransition } from "@/lib/client/safe-action";
import { acceptRules } from "@/app/home/actions";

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
          <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
            {p.trim()}
          </p>
        ))}
    </>
  );
}

function Sections({ sections }: { sections: InfoSection[] }) {
  return (
    <div className="flex flex-col gap-4">
      {sections.map((s) => (
        <section key={s.id} className="flex flex-col gap-1">
          {s.title && <h3 className="font-semibold">{s.title}</h3>}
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
}: {
  sections: InfoSection[];
  accepted: boolean;
  collapsible?: boolean;
}) {
  const { pending, error, run } = useSafeTransition();

  if (collapsible) {
    return (
      <details className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-4">
        <summary className="cursor-pointer font-semibold">Regole e informazioni</summary>
        <div className="mt-3">
          <Sections sections={sections} />
        </div>
      </details>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-4">
      <h2 className="text-lg font-semibold">Regole e informazioni</h2>
      <Sections sections={sections} />
      {accepted ? (
        <p className="text-sm font-medium text-green-700">Regole lette, grazie!</p>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => acceptRules())}
          className="rounded-xl bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50"
        >
          Ho letto le regole
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

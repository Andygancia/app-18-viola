import { publicName } from "@/lib/leaderboard";
import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { ReviewButtons } from "@/components/host/ReviewButtons";
import { ContestCard } from "@/components/host/ContestCard";
import { createAdminClient } from "@/lib/supabase/admin";
import { contestQueues } from "@/lib/malus/contests";
import { listMalusReportsCore } from "@/lib/malus/manage";
import { resolveMissionCommands, teamLabel } from "@/lib/missions/commands";
import { duelBadge, type DuelOutcome } from "@/lib/missions/duel";

type One<T> = T | T[] | null;
function profileLabel(p: { display_name: string; nickname: string | null } | null, fallback: string): string {
  return p ? guestLabel(p.display_name, p.nickname) : fallback;
}

function one<T>(v: One<T>): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

type Row = {
  id: string;
  status: "pending" | "approved" | "rejected";
  photo_path: string | null;
  note: string | null;
  assignments: One<{
    id: number;
    duel_id: number | null;
    user_id: string | null;
    group_id: number | null;
    missions: One<{ title: string | null; points: number }>;
    profiles: One<{ display_name: string; nickname: string | null }>;
    random_person: One<{ display_name: string; nickname: string | null }>;
    random_group: One<{ id: number; name: string | null }>;
    groups: One<{ name: string | null }>;
  }>;
};

async function ReviewContent({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const { supabase } = await requireHost();
  const params = await searchParams;
  const done = params.tab === "done";

  const base = supabase
    .from("submissions")
    .select(
      "id, status, photo_path, note, assignments(id, duel_id, user_id, group_id, missions(title, points), profiles!assignments_user_id_fkey(display_name, nickname), random_person:profiles!assignments_random_person_id_fkey(display_name, nickname), random_group:groups!assignments_random_group_id_fkey(id, name), groups!assignments_group_id_fkey(name))",
    )
    // Proofs of deleted guests without an assignment score nothing: nothing to review.
    .not("assignment_id", "is", null);
  const [{ data }, malusRows] = await Promise.all([
    done
      ? base.in("status", ["approved", "rejected"]).order("reviewed_at", { ascending: false }).limit(50)
      : base.eq("status", "pending").order("created_at", { ascending: true }),
    listMalusReportsCore(createAdminClient()),
  ]);
  const queues = contestQueues(malusRows);
  const contests = done ? queues.decided : queues.open;
  const rows = (data ?? []) as unknown as Row[];

  // One duel_status call, only when a listed proof belongs to a duel; a failure just hides the badges.
  const outcomes = new Map<number, DuelOutcome>();
  if (rows.some((r) => one(r.assignments)?.duel_id != null)) {
    const { data: duels, error: dErr } = await supabase.rpc("duel_status");
    if (dErr) console.error("duel_status failed", dErr);
    for (const d of (duels ?? []) as { assignment_id: number; outcome: DuelOutcome }[]) {
      outcomes.set(d.assignment_id, d.outcome);
    }
  }

  const paths = rows.map((r) => r.photo_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("proofs").createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  const tab = (active: boolean) =>
    `rounded-full border px-3 py-1.5 ${active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"}`;

  return (
    <>
      <h1 className="text-2xl font-bold">Revisione</h1>
      <div className="flex gap-2 text-sm">
        <Link href="/host/review" className={tab(!done)}>
          Da revisionare
        </Link>
        <Link href="/host/review?tab=done" className={tab(done)}>
          Già revisionate
        </Link>
      </div>
      <h2 className="text-lg font-semibold">{done ? "Missioni" : "Missioni da approvare"}</h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const a = one(r.assignments);
          const m = one(a?.missions ?? null);
          const who = a?.group_id
            ? teamLabel({ id: a.group_id, name: one(a.groups)?.name ?? null })
            : profileLabel(one(a?.profiles ?? null), "?");
          const drawn = one(a?.random_person ?? null);
          const drawnGroup = one(a?.random_group ?? null);
          const title = resolveMissionCommands(m?.title ?? null, {
            person: drawn ? publicName(drawn) : null,
            team: drawnGroup ? teamLabel(drawnGroup) : null,
          });
          const outcome = a?.duel_id != null ? outcomes.get(a.id) : undefined;
          const url = r.photo_path ? urls.get(r.photo_path) : undefined;
          return (
            <li
              key={r.id}
              className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900"
            >
              <div>
                <p className="font-medium">
                  {title ?? "Missione"} <span className="font-normal text-zinc-600">· {m?.points ?? 0} punti</span>
                  {outcome && (
                    <span className="ml-2 rounded-full border border-zinc-300 px-2 py-0.5 text-xs font-normal text-zinc-600">
                      {duelBadge(outcome)}
                    </span>
                  )}
                </p>
                <p className="text-sm text-zinc-600">
                  {who}
                  {done && ` · ${r.status === "approved" ? "approvata" : "rifiutata"}`}
                </p>
              </div>
              {url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url} alt={`Prova: ${m?.title ?? "missione"}`} className="max-h-96 w-full rounded-lg object-contain bg-zinc-100" />
              ) : r.photo_path || !r.note ? (
                <p className="text-sm text-zinc-600">{r.photo_path ? "Foto non disponibile" : "Nessuna foto"}</p>
              ) : null}
              {r.note && <p className="whitespace-pre-wrap break-words text-sm">{r.note}</p>}
              <ReviewButtons id={r.id} current={r.status} />
            </li>
          );
        })}
        {rows.length === 0 && (
          <li className="text-zinc-600">{done ? "Nessuna prova revisionata." : "Nessuna prova da revisionare."}</li>
        )}
      </ul>
      <h2 className="text-lg font-semibold">Contestazioni malus</h2>
      <ul className="flex flex-col gap-3">
        {contests.map((c) => (
          <ContestCard key={c.id} row={c} decided={done} />
        ))}
        {contests.length === 0 && (
          <li className="text-zinc-600">{done ? "Nessuna contestazione decisa." : "Nessuna contestazione da decidere."}</li>
        )}
      </ul>
    </>
  );
}

export default function ReviewPage({ searchParams }: PageProps<"/host/review">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <ReviewContent searchParams={searchParams} />
    </Suspense>
  );
}

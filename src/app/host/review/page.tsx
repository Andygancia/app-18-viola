import { publicName } from "@/lib/leaderboard";
import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { DuelVoteButtons } from "@/components/host/DuelVoteButtons";
import { voteTieBadge, votePublicBadge } from "@/lib/missions/vote";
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
    missions: One<{ title: string | null; points: number; vote: boolean | null }>;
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
      "id, status, photo_path, note, assignments(id, duel_id, user_id, group_id, missions(title, points, vote), profiles!assignments_user_id_fkey(display_name, nickname), random_person:profiles!assignments_random_person_id_fkey(display_name, nickname), random_group:groups!assignments_random_group_id_fkey(id, name), groups!assignments_group_id_fkey(name))",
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

  // Closed votes touching the listed proofs: by the presser's assignment, or by the duel opponent's.
  type Poll = {
    id: number;
    assignment_id: number;
    other_assignment_id: number | null;
    closed_at: string | null;
    count_a: number | null;
    count_b: number | null;
  };
  const pollByAssignment = new Map<number, Poll>();
  const assignmentIds = rows.map((r) => one(r.assignments)?.id).filter((x): x is number => x != null);
  if (assignmentIds.length) {
    const list = assignmentIds.join(",");
    const { data: polls, error: pErr } = await supabase
      .from("polls")
      .select("id, assignment_id, other_assignment_id, closed_at, count_a, count_b")
      .not("closed_at", "is", null)
      .or(`assignment_id.in.(${list}),other_assignment_id.in.(${list})`)
      .order("id", { ascending: true });
    if (pErr) console.error("polls failed", pErr);
    for (const p of (polls ?? []) as Poll[]) {
      pollByAssignment.set(p.assignment_id, p);
      if (p.other_assignment_id != null) pollByAssignment.set(p.other_assignment_id, p);
    }
  }
  const rowByAssignment = new Map<number, Row>();
  for (const r of rows) {
    const id = one(r.assignments)?.id;
    if (id != null) rowByAssignment.set(id, r);
  }

  const paths = rows.map((r) => r.photo_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("proofs").createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  const tab = (active: boolean) =>
    `hv-btn-sm rounded-full ${active ? "hv-btn" : "hv-btn-quiet"}`;

  return (
    <>
      <h1 className="hv-page-title">Revisione</h1>
      <div className="flex gap-2 text-sm">
        <Link href="/host/review" className={tab(!done)}>
          Da revisionare
        </Link>
        <Link href="/host/review?tab=done" className={tab(done)}>
          Già revisionate
        </Link>
      </div>
      <h2 className="hv-section-title">{done ? "Missioni" : "Missioni da approvare"}</h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const a = one(r.assignments);
          const poll = a ? pollByAssignment.get(a.id) : undefined;
          const tied = !done && poll != null && poll.count_a === poll.count_b;
          const decidedByPublic = done && poll != null && poll.count_a !== poll.count_b;
          const voteBadge = tied
            ? voteTieBadge(poll.count_a, poll.count_b)
            : decidedByPublic
              ? votePublicBadge(poll.count_a, poll.count_b)
              : null;
          const isDuelTie = tied && poll.other_assignment_id != null;
          // A tied duel is one card for the pair, shown at the first row; the second is skipped.
          if (
            isDuelTie &&
            rows.findIndex((x) => {
              const id = one(x.assignments)?.id;
              return id === poll.assignment_id || id === poll.other_assignment_id;
            }) !== rows.indexOf(r)
          ) {
            return null;
          }
          const pair = isDuelTie
            ? [poll.assignment_id, poll.other_assignment_id as number].map((id) => rowByAssignment.get(id))
            : [r];
          const both = pair.every((x) => x != null);
          const m = one(a?.missions ?? null);
          const drawn = one(a?.random_person ?? null);
          const drawnGroup = one(a?.random_group ?? null);
          const title = resolveMissionCommands(m?.title ?? null, {
            person: drawn ? publicName(drawn) : null,
            team: drawnGroup ? teamLabel(drawnGroup) : null,
          });
          const outcome = a?.duel_id != null && !isDuelTie ? outcomes.get(a.id) : undefined;
          const whoOf = (x: Row | undefined | null) => {
            const xa = one(x?.assignments ?? null);
            return xa?.group_id
              ? teamLabel({ id: xa.group_id, name: one(xa.groups)?.name ?? null })
              : profileLabel(one(xa?.profiles ?? null), "?");
          };
          return (
            <li key={r.id} className="hv-card flex flex-col gap-2">
              <div>
                <p className="font-medium">
                  {title ?? "Missione"} <span className="font-normal text-vv-text2">· {m?.points ?? 0} punti</span>
                  {outcome && (
                    <span className="hv-badge hv-badge-muted ml-2 font-normal">{duelBadge(outcome)}</span>
                  )}
                  {voteBadge && <span className="hv-badge hv-badge-muted ml-2 font-normal">{voteBadge}</span>}
                </p>
                {!isDuelTie && (
                  <p className="text-sm text-vv-text2">
                    {whoOf(r)}
                    {done && ` · ${r.status === "approved" ? "approvata" : "rifiutata"}`}
                  </p>
                )}
              </div>
              {pair.map((x, i) => {
                if (!x) return null;
                const url = x.photo_path ? urls.get(x.photo_path) : undefined;
                return (
                  <div key={x.id} className="flex flex-col gap-2">
                    {isDuelTie && <p className="text-sm font-medium">{whoOf(x)}</p>}
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt={`Prova: ${m?.title ?? "missione"}${isDuelTie ? ` (${i + 1})` : ""}`} className="max-h-96 w-full rounded-lg object-contain bg-vv-bg" />
                    ) : x.photo_path || !x.note ? (
                      <p className="text-sm text-vv-text2">{x.photo_path ? "Foto non disponibile" : "Nessuna foto"}</p>
                    ) : null}
                    {x.note && <p className="whitespace-pre-wrap break-words text-sm">{x.note}</p>}
                  </div>
                );
              })}
              {isDuelTie ? (
                both ? (
                  <DuelVoteButtons
                    pollId={poll.id}
                    options={pair.map((x) => ({ assignmentId: one(x!.assignments)!.id, name: whoOf(x) }))}
                  />
                ) : (
                  <p className="text-sm text-vv-text2">L&apos;altra prova del duello non è più in attesa.</p>
                )
              ) : done && a?.duel_id != null && m?.vote ? (
                // A duel decided by vote (public or host tie-break) is final: no plain Approva/Rifiuta.
                <p className="text-sm text-vv-text2">Duello a votazione: esito definitivo.</p>
              ) : (
                <ReviewButtons id={r.id} current={r.status} />
              )}
            </li>
          );
        })}
        {rows.length === 0 && (
          <li className="text-vv-text2">{done ? "Nessuna prova revisionata." : "Nessuna prova da revisionare."}</li>
        )}
      </ul>
      <h2 className="hv-section-title">Contestazioni malus</h2>
      <ul className="flex flex-col gap-3">
        {contests.map((c) => (
          <ContestCard key={c.id} row={c} decided={done} />
        ))}
        {contests.length === 0 && (
          <li className="text-vv-text2">{done ? "Nessuna contestazione decisa." : "Nessuna contestazione da decidere."}</li>
        )}
      </ul>
    </>
  );
}

export default function ReviewPage({ searchParams }: PageProps<"/host/review">) {
  return (
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <ReviewContent searchParams={searchParams} />
    </Suspense>
  );
}

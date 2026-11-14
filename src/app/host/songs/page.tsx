import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { ToggleButton } from "@/components/host/ToggleButton";
import { groupSongsByGuest } from "@/lib/songs";
import { setSongPlayed } from "../actions";

async function SongsContent({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const { supabase } = await requireHost();
  const params = await searchParams;
  const onlyUnplayed = params.filter === "unplayed";

  let query = supabase
    .from("song_requests")
    .select("id, user_id, title, artist, played, created_at")
    .order("created_at");
  if (onlyUnplayed) query = query.eq("played", false);
  const [{ data: songData }, { data: guestData }] = await Promise.all([
    query,
    supabase.from("profiles").select("id, display_name, nickname").eq("is_host", false).eq("role", "guest"),
  ]);
  const songs = songData ?? [];
  // "Tutte" lists every guest (also who proposed nothing); "Non suonate" only guests with songs left.
  const groups = groupSongsByGuest(guestData ?? [], songs, { includeEmpty: !onlyUnplayed });

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1.5 ${active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"}`;

  return (
    <>
      <h1 className="text-2xl font-bold">Canzoni ({songs.length})</h1>
      <div className="flex gap-2 text-sm">
        <Link href="/host/songs" className={chip(!onlyUnplayed)}>
          Tutte
        </Link>
        <Link href="/host/songs?filter=unplayed" className={chip(onlyUnplayed)}>
          Non suonate
        </Link>
      </div>
      <div className="flex flex-col gap-4">
        {groups.map(({ guest, songs: list }) => (
          <section key={guest.id} className="flex flex-col gap-2">
            <h2 className="flex items-baseline justify-between font-semibold">
              <span>{guestLabel(guest.display_name, guest.nickname)}</span>
              <span className="text-sm font-normal text-zinc-600">
                {list.length} {list.length === 1 ? "canzone" : "canzoni"}
              </span>
            </h2>
            {list.length === 0 ? (
              <p className="text-sm text-zinc-600">Nessuna canzone proposta.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {list.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900"
                  >
                    <p className="min-w-0 font-medium">
                      {s.title}
                      {s.artist && <span className="font-normal text-zinc-600"> - {s.artist}</span>}
                    </p>
                    <ToggleButton
                      on={s.played}
                      labelOn="Suonata"
                      labelOff="Da suonare"
                      action={setSongPlayed.bind(null, s.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        {groups.length === 0 && (
          <p className="text-zinc-600">{onlyUnplayed ? "Nessuna canzone da suonare." : "Nessun invitato."}</p>
        )}
      </div>
    </>
  );
}

export default function SongsPage({ searchParams }: PageProps<"/host/songs">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <SongsContent searchParams={searchParams} />
    </Suspense>
  );
}

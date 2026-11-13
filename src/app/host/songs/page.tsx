import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { ToggleButton } from "@/components/host/ToggleButton";
import { setSongPlayed } from "../actions";

async function SongsContent({ searchParams }: { searchParams: Promise<{ [k: string]: string | string[] | undefined }> }) {
  const { supabase } = await requireHost();
  const params = await searchParams;
  const onlyUnplayed = params.filter === "unplayed";

  let query = supabase
    .from("song_requests")
    .select("id, title, artist, link, played, created_at, profiles(display_name)")
    .order("created_at");
  if (onlyUnplayed) query = query.eq("played", false);
  const { data } = await query;
  const songs = data ?? [];

  return (
    <>
      <h1 className="text-2xl font-bold">Canzoni ({songs.length})</h1>
      <div className="flex gap-2 text-sm">
        <Link
          href="/host/songs"
          className={`rounded-full border px-3 py-1.5 ${!onlyUnplayed ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"}`}
        >
          Tutte
        </Link>
        <Link
          href="/host/songs?filter=unplayed"
          className={`rounded-full border px-3 py-1.5 ${onlyUnplayed ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"}`}
        >
          Non suonate
        </Link>
      </div>
      <ul className="flex flex-col gap-2">
        {songs.map((s) => {
          const p = s.profiles as { display_name: string } | { display_name: string }[] | null;
          const who = Array.isArray(p) ? p[0]?.display_name : p?.display_name;
          return (
            <li
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {s.title} <span className="font-normal text-zinc-600">- {s.artist}</span>
                </p>
                <p className="text-sm text-zinc-600">
                  Proposta da {who ?? "?"}
                  {s.link && (
                    <>
                      {" "}
                      <a href={s.link} target="_blank" rel="noopener noreferrer" className="underline">
                        link
                      </a>
                    </>
                  )}
                </p>
              </div>
              <ToggleButton
                on={s.played}
                labelOn="Suonata"
                labelOff="Da suonare"
                action={setSongPlayed.bind(null, s.id)}
              />
            </li>
          );
        })}
        {songs.length === 0 && <li className="text-zinc-600">Nessuna canzone.</li>}
      </ul>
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

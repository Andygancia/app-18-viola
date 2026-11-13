import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { LeaderboardView } from "@/components/LeaderboardView";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { createClient } from "@/lib/supabase/server";

async function LeaderboardContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await supabase.rpc("leaderboard");

  return (
    <>
      <AutoRefresh seconds={30} />
      <h1 className="text-2xl font-bold">Classifica</h1>
      {error ? (
        error.message.includes("leaderboard_hidden") ? (
          <p className="rounded-xl border border-zinc-200 bg-white p-4 text-zinc-900">
            La classifica sarà svelata a fine serata
          </p>
        ) : (
          <p role="alert" className="text-red-600">
            Non riusciamo a caricare la classifica.
          </p>
        )
      ) : (
        <LeaderboardView rows={(data ?? []) as LeaderboardRow[]} currentUserId={auth.user?.id} />
      )}
      <Link href="/home" className="underline">
        Torna alle missioni
      </Link>
    </>
  );
}

export default function LeaderboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 px-4 py-8">
      <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
        <LeaderboardContent />
      </Suspense>
    </main>
  );
}

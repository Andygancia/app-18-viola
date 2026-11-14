import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { LeaderboardView } from "@/components/LeaderboardView";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { signAvatarUrls } from "@/lib/profile/avatars";
import { createClient } from "@/lib/supabase/server";

async function LeaderboardContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("role, is_host")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (me && !me.is_host && me.role === "access") redirect("/accesso");
  }
  const { data, error } = await supabase.rpc("leaderboard");
  const rows = (data ?? []) as LeaderboardRow[];
  const urls = await signAvatarUrls(supabase, rows.map((r) => r.avatar_path));
  const withUrls = rows.map((r) => ({ ...r, avatar_url: r.avatar_path ? (urls.get(r.avatar_path) ?? null) : null }));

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
        <LeaderboardView rows={withUrls} currentUserId={auth.user?.id} />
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

import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { LeaderboardView } from "@/components/LeaderboardView";
import { ToggleButton } from "@/components/host/ToggleButton";
import { ProjectorReveal } from "@/components/vv/ProjectorReveal";
import { requireHost } from "@/lib/auth/require-host";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { signAvatarUrls } from "@/lib/profile/avatars";
import { updateSettings } from "../actions";

async function setVisible(next: boolean): Promise<void> {
  "use server";
  await updateSettings({ leaderboardVisible: next });
}

async function HostLeaderboardContent({
  searchParams,
}: {
  searchParams: Promise<{ proiettore?: string }>;
}) {
  const { supabase } = await requireHost();
  const { proiettore } = await searchParams;
  const [{ data }, { data: settings }] = await Promise.all([
    supabase.rpc("leaderboard"),
    supabase.from("event_settings").select("leaderboard_visible, phase").eq("id", 1).maybeSingle(),
  ]);
  const raw = (data ?? []) as LeaderboardRow[];
  const urls = await signAvatarUrls(supabase, raw.map((r) => r.avatar_path));
  const rows = raw.map((r) => ({ ...r, avatar_url: r.avatar_path ? (urls.get(r.avatar_path) ?? null) : null }));

  if (proiettore === "1") {
    return (
      // Self-contained VV18 dark screen: fixed over the host shell, so no other host page changes.
      <div className="vv-theme fixed inset-0 z-50 overflow-auto p-6">
        <AutoRefresh seconds={15} />
        <div className="mx-auto max-w-6xl">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="font-vv-mono text-xl tracking-[3px] text-vv-lilac">VV18</p>
              <h1 className="font-display text-5xl font-bold tracking-wide text-vv-text">
                {settings?.phase === "finished" ? "CLASSIFICA FINALE" : "CLASSIFICA"}
              </h1>
            </div>
            <Link
              href="/host/leaderboard"
              className="rounded-lg border border-vv-violet/50 px-3 py-1 text-sm text-vv-lilac"
            >
              Esci
            </Link>
          </div>
          <ProjectorReveal rows={rows} />
        </div>
      </div>
    );
  }

  return (
    <>
      <AutoRefresh seconds={30} />
      <h1 className="text-2xl font-bold">Classifica</h1>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleButton
          on={!!settings?.leaderboard_visible}
          labelOn="Visibile agli invitati"
          labelOff="Nascosta agli invitati"
          action={setVisible}
        />
        <Link
          href="/host/leaderboard?proiettore=1"
          className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
        >
          Proiettore
        </Link>
      </div>
      <LeaderboardView rows={rows} />
    </>
  );
}

export default function HostLeaderboardPage(props: PageProps<"/host/leaderboard">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <HostLeaderboardContent searchParams={props.searchParams} />
    </Suspense>
  );
}

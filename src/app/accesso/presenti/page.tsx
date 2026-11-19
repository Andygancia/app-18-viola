import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessTabBar } from "@/components/access/AccessTabBar";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InstallExemptMarker } from "@/components/install/InstallExemptMarker";
import { TutorialFlow } from "@/components/tutorial/TutorialFlow";
import { loadTutorialData } from "@/lib/tutorial/load";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { BoardingList } from "@/components/access/BoardingList";
import { loadShuttleCore, splitShuttle } from "@/lib/access/shuttle";
import { postLoginPath } from "@/lib/auth/destination";
import { createClient } from "@/lib/supabase/server";

function Section({
  title,
  names,
  empty,
  dot,
}: {
  title: string;
  names: string[];
  empty: string;
  /** Status dot colour: green for present, orange for not yet arrived. */
  dot: "ok" | "warn";
}) {
  const dotClass = dot === "ok" ? "bg-vv-ok" : "bg-vv-warn";
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-vv-mono text-xs tracking-widest text-vv-text2">{title}</h2>
      {names.length === 0 ? (
        <p className="text-sm text-vv-text2">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {names.map((n, i) => (
            <li
              key={`${i}-${n}`}
              className="flex items-center gap-3 rounded-xl bg-vv-card px-4 py-3 font-vv-sans text-base text-vv-text"
            >
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dotClass}`} />
              {n}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function PresentiContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_host, tutorial_done_at")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile || profile.is_host || profile.role !== "access") {
    redirect(await postLoginPath(supabase));
  }

  if (profile.tutorial_done_at === null) {
    // First run: the staff tutorial replaces the page (no tab bar, wake lock or refresh).
    return (
      <>
        {/* After the role check: only access accounts get here. */}
        <InstallExemptMarker />
        <TutorialFlow
          path="access"
          mode="first"
          data={await loadTutorialData(supabase)}
          profile={null}
          push={{ passkeyConfigured: false, hasPasskey: false }}
          exitHref="/accesso"
        />
      </>
    );
  }

  const { trip, rows } = await loadShuttleCore(supabase);
  const split = splitShuttle(trip, rows);
  const logo = <h1 className="vv-logo text-4xl">VV18</h1>;

  return (
    <>
      <InstallExemptMarker />
      {/* Refresh through the proxy: a disabled account is signed out. */}
      <AutoRefresh seconds={30} />
      {!split ? (
        <>
          <header className="flex flex-col gap-1">{logo}</header>
          <p className="text-sm text-vv-text2">Nessun viaggio in corso.</p>
        </>
      ) : trip === "back" ? (
        <BoardingList heading={logo} pending={split.pending} done={split.done} />
      ) : (
        <>
          <header className="flex flex-col gap-1">
            {logo}
            <p className="font-vv-mono text-sm tracking-widest text-vv-text">
              ANDATA · {split.done.length} PRESENTI · {split.pending.length} NON ANCORA ARRIVATI
            </p>
          </header>
          <Section
            title="NON ANCORA ARRIVATI"
            names={split.pending.map((e) => e.label)}
            empty="Nessuno da aspettare."
            dot="warn"
          />
          <Section
            title="PRESENTI"
            names={split.done.map((e) => e.label)}
            empty="Ancora nessuno."
            dot="ok"
          />
        </>
      )}
      <Link href="/tutorial" className="text-sm text-vv-text2 underline underline-offset-4">
        Rivedi tutorial
      </Link>
      <AccessTabBar />
    </>
  );
}

export default function PresentiPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-1 flex-col gap-6 vv-theme px-4 pb-24 pt-8">
      <VvBodyTheme />
      <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
        <PresentiContent />
      </Suspense>
    </main>
  );
}

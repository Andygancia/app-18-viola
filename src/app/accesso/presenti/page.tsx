import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessTabBar } from "@/components/access/AccessTabBar";
import { AutoRefresh } from "@/components/AutoRefresh";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { splitPresence } from "@/lib/access/presence";
import { postLoginPath } from "@/lib/auth/destination";
import { createClient } from "@/lib/supabase/server";

function Section({ title, names, empty }: { title: string; names: string[]; empty: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-vv-mono text-xs tracking-widest text-vv-text2">{title}</h2>
      {names.length === 0 ? (
        <p className="text-sm text-vv-text2">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {names.map((n) => (
            <li key={n} className="rounded-xl bg-vv-card px-4 py-3 font-vv-sans text-base text-vv-text">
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
    .select("role, is_host")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile || profile.is_host || profile.role !== "access") {
    redirect(await postLoginPath(supabase));
  }

  const { data: rows } = await supabase
    .from("profiles")
    .select("display_name, nickname, checked_in_at")
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null);
  const { present, missing } = splitPresence(rows ?? []);

  return (
    <>
      {/* Refresh through the proxy: a disabled account is signed out. */}
      <AutoRefresh seconds={30} />
      <header className="flex flex-col gap-1">
        <h1 className="vv-logo text-4xl">VV18</h1>
        <p className="font-vv-mono text-sm tracking-widest text-vv-text">
          {present.length} PRESENTI · {missing.length} DA ARRIVARE
        </p>
      </header>
      <Section title="DA ARRIVARE" names={missing} empty="Nessuno da aspettare." />
      <Section title="PRESENTI" names={present} empty="Ancora nessuno." />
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
      <AccessTabBar />
    </main>
  );
}

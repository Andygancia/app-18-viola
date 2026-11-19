import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessTabBar } from "@/components/access/AccessTabBar";
import { WakeLock } from "@/components/access/WakeLock";
import { AutoRefresh } from "@/components/AutoRefresh";
import { InstallExemptMarker } from "@/components/install/InstallExemptMarker";
import { TutorialFlow } from "@/components/tutorial/TutorialFlow";
import { loadTutorialData } from "@/lib/tutorial/load";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { postLoginPath } from "@/lib/auth/destination";
import { loginQrDataUrl, requestOrigin } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { logoutAction } from "../login/actions";

async function AccessContent() {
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

  const dataUrl = await loginQrDataUrl(await requestOrigin());

  return (
    <>
      <InstallExemptMarker />
      <WakeLock />
      {/* The screen stays on, so refresh through the proxy: a disabled account is signed out. */}
      <AutoRefresh seconds={30} />
      <h1 className="vv-logo text-4xl">VV18</h1>
      <div className="w-full max-w-[min(18rem,42dvh)] rounded-3xl bg-white p-4 shadow-[0_0_60px_rgba(168,85,247,0.25)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={dataUrl} alt="QR code per entrare" width={512} height={512} className="h-auto w-full" />
      </div>
      <p className="font-display text-xl font-bold text-vv-text">Scansiona per entrare</p>
      <form action={logoutAction}>
        <button type="submit" className="text-sm text-vv-text2 underline underline-offset-4">
          Esci
        </button>
      </form>
      <Link href="/tutorial" className="text-sm text-vv-text2 underline underline-offset-4">
        Rivedi tutorial
      </Link>
      <AccessTabBar />
    </>
  );
}

export default function AccessPage() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-6 vv-theme px-4 pb-20 pt-6 text-center">
      <VvBodyTheme />
      <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
        <AccessContent />
      </Suspense>
    </main>
  );
}

import { Suspense } from "react";
import { InstallExemptMarker } from "@/components/install/InstallExemptMarker";
import { ReviewCount } from "@/components/host/ReviewCount";
import { HostCodeBanner } from "@/components/host/shell/HostCodeBanner";
import { HostContent } from "@/components/host/shell/HostContent";
import { HostNav } from "@/components/host/shell/HostNav";
import { IconLogout } from "@/components/vv/icons";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { logoutAction } from "@/app/login/actions";
import { requireHost } from "@/lib/auth/require-host";

async function HostGuard({ children }: { children: React.ReactNode }) {
  const { supabase, userId } = await requireHost();
  return (
    <>
      {/* After requireHost: a host's phone is never blocked by the install guide. */}
      <InstallExemptMarker />
      <HostCodeBanner supabase={supabase} userId={userId} />
      {children}
    </>
  );
}

const logout = (
  <form action={logoutAction}>
    <button
      type="submit"
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-vv-ko transition-colors duration-150 hover:bg-vv-card2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-vv-lilac"
    >
      <IconLogout size={18} />
      Esci
    </button>
  </form>
);

export default function HostLayout({ children }: LayoutProps<"/host">) {
  return (
    <div className="vv-theme min-h-dvh lg:pl-60 print:bg-white print:pl-0 print:text-black">
      <VvBodyTheme />
      {/* HostNav reads the search params (projector mode): it needs its own boundary. */}
      <Suspense fallback={<div className="h-14 lg:hidden print:hidden" />}>
        <HostNav
          reviewBadge={
            <Suspense fallback={null}>
              <ReviewCount />
            </Suspense>
          }
          logout={logout}
        />
      </Suspense>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6">
        <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
          <HostContent>
            <HostGuard>{children}</HostGuard>
          </HostContent>
        </Suspense>
      </div>
    </div>
  );
}

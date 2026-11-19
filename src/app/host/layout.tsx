import Link from "next/link";
import { Suspense } from "react";
import { InstallExemptMarker } from "@/components/install/InstallExemptMarker";
import { ReviewCount } from "@/components/host/ReviewCount";
import { logoutAction } from "@/app/login/actions";
import { requireHost } from "@/lib/auth/require-host";

const LINKS = [
  { href: "/host", label: "Riepilogo" },
  { href: "/host/phases", label: "Fasi" },
  { href: "/host/guests", label: "Invitati" },
  { href: "/host/missions", label: "Missioni" },
  { href: "/host/plan", label: "Piano" },
  { href: "/host/leaderboard", label: "Classifica" },
  { href: "/host/punti", label: "Assegna punti" },
  { href: "/host/evenings", label: "Serate" },
  { href: "/host/review", label: "Revisione" },
  { href: "/host/photos", label: "Foto" },
  { href: "/host/songs", label: "Canzoni" },
  { href: "/host/info", label: "Info" },
  { href: "/host/qr", label: "QR" },
  { href: "/host/settings", label: "Impostazioni" },
];

async function HostGuard({ children }: { children: React.ReactNode }) {
  await requireHost();
  return (
    <>
      {/* After requireHost: a host's phone is never blocked by the install guide. */}
      <InstallExemptMarker />
      {children}
    </>
  );
}

export default function HostLayout({ children }: LayoutProps<"/host">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6">
      <nav aria-label="Host" className="flex flex-wrap gap-2 print:hidden">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          >
            {l.label}
            {l.href === "/host/review" && (
              <Suspense fallback={null}>
                <ReviewCount />
              </Suspense>
            )}
          </Link>
        ))}
        <form action={logoutAction} className="ml-auto">
          <button
            type="submit"
            className="rounded-full border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700"
          >
            Esci
          </button>
        </form>
      </nav>
      <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
        <HostGuard>{children}</HostGuard>
      </Suspense>
    </div>
  );
}

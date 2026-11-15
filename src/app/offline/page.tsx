import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { RetryButton } from "./RetryButton";

// Fully static: the service worker precaches this page and shows it when a navigation fails.
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-1 flex-col items-center justify-center gap-6 vv-theme px-4 text-center">
      <VvBodyTheme />
      <h1 className="vv-logo text-4xl">VV18</h1>
      <h2 className="font-display text-2xl tracking-widest text-vv-text">CONNESSIONE ASSENTE</h2>
      <p className="font-vv-sans text-base text-vv-text2">Controlla la rete e riprova.</p>
      <RetryButton />
    </main>
  );
}

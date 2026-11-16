// Fully static and hydration-free: the service worker precaches this page and shows it when a
// navigation fails. RIPROVA is a plain GET form (no action = the current URL), so it works
// even if no script ever loads. The body background is set inline for the same reason.
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-1 flex-col items-center justify-center gap-6 vv-theme px-4 text-center">
      <style>{"body{background:#0b0711}"}</style>
      <h1 className="vv-logo text-4xl">VV18</h1>
      <h2 className="font-display text-2xl tracking-widest text-vv-text">CONNESSIONE ASSENTE</h2>
      <p className="font-vv-sans text-base text-vv-text2">Controlla la rete e riprova.</p>
      <form method="get">
        <button type="submit" className="vv-btn">
          RIPROVA
        </button>
      </form>
    </main>
  );
}

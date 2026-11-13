"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-4 py-10 text-center">
      <h1 className="text-xl font-bold">Qualcosa è andato storto</h1>
      <p className="text-zinc-600">Controlla la connessione e riprova.</p>
      <button
        type="button"
        onClick={() => reset()}
        className="rounded-lg bg-black px-4 py-3 text-base font-semibold text-white"
      >
        Riprova
      </button>
    </main>
  );
}

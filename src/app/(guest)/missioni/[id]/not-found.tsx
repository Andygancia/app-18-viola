import Link from "next/link";

/** A mission id that does not exist or is not the guest's (or their team's). */
export default function MissionNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 px-4 py-2">
      <section className="vv-card px-4 py-[26px] text-center">
        <p className="vv-label">MISSIONI</p>
        <h1 className="mb-1.5 mt-2 font-display text-xl font-bold tracking-wide text-vv-text">
          MISSIONE NON TROVATA
        </h1>
        <p className="text-sm text-vv-text2">Questa missione non esiste o non è tra le tue.</p>
        <Link href="/missioni" className="vv-btn mt-4 w-full">
          TORNA ALLE MISSIONI
        </Link>
      </section>
    </main>
  );
}

"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="it">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2.5rem 1rem", textAlign: "center" }}>
        <h1>Qualcosa è andato storto</h1>
        <p>Controlla la connessione e riprova.</p>
        <button
          type="button"
          onClick={() => reset()}
          style={{ padding: "0.75rem 1rem", fontSize: "1rem", fontWeight: 600, background: "#000", color: "#fff", border: 0, borderRadius: 8 }}
        >
          Riprova
        </button>
      </body>
    </html>
  );
}

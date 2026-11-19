/** Last screen: the "Inizia" button lives in the flow's footer. */
export function DoneStep({ path }: { path: "guest" | "access" }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
      <p className="vv-logo text-6xl motion-safe:animate-[vv-fade-in_500ms_ease-out]">VV18</p>
      <h1 className="font-display text-3xl font-bold text-vv-text">Sei pronto!</h1>
      <p className="text-[15px] leading-relaxed text-vv-text2">
        {path === "guest"
          ? "Tieni il telefono a portata di mano: le missioni arrivano quando meno te lo aspetti."
          : "Tieni aperta la schermata del QR: gli invitati la inquadrano per entrare."}
      </p>
    </div>
  );
}

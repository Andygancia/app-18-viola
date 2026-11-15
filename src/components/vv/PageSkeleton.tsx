type Variant = "home" | "missioni" | "detail" | "leaderboard";

/** Pulsing placeholder block in the VV18 card colour. */
function Block({ className = "" }: { className?: string }) {
  return <div className={`rounded-2xl bg-vv-card motion-safe:animate-pulse ${className}`} />;
}

function Body({ variant }: { variant: Variant }) {
  switch (variant) {
    case "home":
      return (
        <>
          <Block className="h-48" />
          <div className="grid grid-cols-3 gap-3">
            <Block className="h-16" />
            <Block className="h-16" />
            <Block className="h-16" />
          </div>
        </>
      );
    case "missioni":
      return (
        <>
          <Block className="h-6 w-40 rounded-lg" />
          <div className="flex gap-2">
            <Block className="h-8 w-20 rounded-full" />
            <Block className="h-8 w-20 rounded-full" />
            <Block className="h-8 w-20 rounded-full" />
          </div>
          <Block className="h-24" />
          <Block className="h-24" />
          <Block className="h-24" />
        </>
      );
    case "detail":
      return (
        <>
          <Block className="h-5 w-24 rounded-lg" />
          <Block className="h-28" />
          <Block className="h-8 w-3/4 rounded-lg" />
          <Block className="h-12" />
        </>
      );
    case "leaderboard":
      return (
        <>
          {Array.from({ length: 5 }, (_, i) => (
            <Block key={i} className="h-16" />
          ))}
        </>
      );
  }
}

/** Instant loading placeholder rendered inside the guest layout (header and tab bar stay). */
export function PageSkeleton({ variant }: { variant: Variant }) {
  return (
    <div role="status" aria-busy="true" aria-label="Caricamento" className="flex flex-col gap-3 py-2">
      <Body variant={variant} />
    </div>
  );
}

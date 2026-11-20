/** Three dots showing a mission's difficulty (1–3): filled up to `level`, outlined for the rest. */
export function DifficultyDots({ level, size = 6 }: { level: number; size?: number }) {
  const lv = Math.min(3, Math.max(1, Math.round(level) || 1));
  return (
    <span
      role="img"
      aria-label={`Difficoltà ${lv} su 3`}
      className="inline-flex shrink-0 items-center gap-[3px] align-middle"
    >
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{ width: size, height: size }}
          className={`block rounded-full border ${i <= lv ? "border-vv-lilac bg-vv-lilac" : "border-vv-lilac/60"}`}
        />
      ))}
    </span>
  );
}

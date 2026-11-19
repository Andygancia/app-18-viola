type Props = {
  values: (number | null)[];
  max?: number;
  label: string;
};

const W = 120;
const H = 32;
const PAD = 2;

export function Sparkline({ values, max, label }: Props) {
  const nums = values.filter((v): v is number => v !== null);
  const top = Math.max(max ?? 0, ...nums, 1);
  const n = Math.max(values.length - 1, 1);
  const x = (i: number) => (values.length > 1 ? (i / n) * W : W - PAD);
  const y = (v: number) => H - PAD - (Math.min(v, top) / top) * (H - PAD * 2);

  // Split into contiguous runs; null breaks the line.
  const runs: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) runs.push(cur);
      cur = [];
    } else {
      cur.push({ i, v });
    }
  });
  if (cur.length) runs.push(cur);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
      className="h-8 w-full"
    >
      {runs.map((run, k) => {
        const pts = run.map((p) => `${x(p.i)},${y(p.v)}`).join(" ");
        const area = `${x(run[0].i)},${H} ${pts} ${x(run[run.length - 1].i)},${H}`;
        return (
          <g key={k}>
            {run.length > 1 && (
              <polygon points={area} fill="var(--vv-violet)" fillOpacity={0.15} />
            )}
            {run.length > 1 ? (
              <polyline
                points={pts}
                fill="none"
                stroke="var(--vv-violet)"
                strokeWidth={1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <circle cx={x(run[0].i)} cy={y(run[0].v)} r={1.5} fill="var(--vv-violet)" />
            )}
          </g>
        );
      })}
    </svg>
  );
}

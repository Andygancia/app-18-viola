const SIZES = {
  sm: "h-8 w-8 text-sm",
  lg: "h-20 w-20 text-3xl",
} as const;

export function Avatar({
  url,
  name,
  size = "sm",
}: {
  url: string | null;
  name: string;
  size?: keyof typeof SIZES;
}) {
  const cls = `${SIZES[size]} shrink-0 rounded-full`;
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" className={`${cls} object-cover`} />
    );
  }
  const initial = (Array.from(name.trim())[0] ?? "?").toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={`${cls} flex items-center justify-center bg-zinc-200 font-semibold text-zinc-700`}
    >
      {initial}
    </span>
  );
}

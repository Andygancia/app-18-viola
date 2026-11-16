// Request classification for the service worker. public/sw.js cannot import TS and keeps an
// inline copy of this logic: keep the two in sync.

export type RequestClass = "static" | "asset" | "navigate" | "bypass";

export const SW_CACHE_NAME = "vv18-static-v1";

/** Fetched and cached at install time (kept small for slow first visits). */
export const SW_PRECACHE_PATHS = [
  "/offline",
  "/icon-192.png",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
];

/** Stale-while-revalidate assets: the precached ones plus the large icons, cached on first use. */
export const SW_ASSET_PATHS = [...SW_PRECACHE_PATHS, "/icon-512.png", "/icon-maskable-512.png"];

export function classifyRequest(input: {
  url: string;
  method: string;
  mode: string;
  origin: string;
  headers: Record<string, string>;
}): RequestClass {
  if (input.method !== "GET") return "bypass";
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return "bypass";
  }
  if (url.origin !== input.origin) return "bypass";
  if (url.searchParams.has("_rsc")) return "bypass";
  for (const name of Object.keys(input.headers)) {
    if (name.toLowerCase() === "rsc") return "bypass";
  }
  const path = url.pathname;
  if (path.startsWith("/api/")) return "bypass";
  if (path.startsWith("/_next/static/")) return "static";
  if (SW_ASSET_PATHS.includes(path)) return "asset";
  if (input.mode === "navigate") return "navigate";
  return "bypass";
}

export function staleCacheNames(names: string[], current: string): string[] {
  return names.filter((n) => n.startsWith("vv18-") && n !== current);
}

/**
 * Same-origin /_next/static/ URLs referenced by an HTML document (CSS, JS chunks, fonts),
 * de-duplicated, as root-relative paths. Used to precache the offline page's own assets.
 */
export function extractStaticUrls(html: string): string[] {
  const found = new Set<string>();
  const re = /\/_next\/static\/[^"'\s\\)<>]+/g;
  for (const m of html.matchAll(re)) {
    found.add(m[0].replace(/&amp;/g, "&"));
  }
  return [...found];
}

/**
 * A /_next/static/ response is cache-first only if the server marks it immutable-ish: production
 * serves hashed chunks as immutable, `next dev` serves `no-cache, must-revalidate`.
 */
export function isCacheableStatic(cacheControl: string | null): boolean {
  if (!cacheControl) return true;
  return !/no-cache|no-store/i.test(cacheControl);
}

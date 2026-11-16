// Request classification for the service worker. public/sw.js cannot import TS and keeps an
// inline copy of this logic: keep the two in sync.

export type RequestClass = "static" | "asset" | "navigate" | "bypass";

export const SW_CACHE_NAME = "vv18-static-v1";

export const SW_ASSET_PATHS = [
  "/offline",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
];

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

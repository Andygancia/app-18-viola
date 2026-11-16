import { describe, expect, it } from "vitest";
import {
  SW_ASSET_PATHS,
  SW_PRECACHE_PATHS,
  classifyRequest,
  extractStaticUrls,
  isCacheableStatic,
  staleCacheNames,
} from "@/lib/sw/rules";

const origin = "https://app.test";
const req = (url: string, over: Partial<Parameters<typeof classifyRequest>[0]> = {}) =>
  classifyRequest({ url, method: "GET", mode: "cors", origin, headers: {}, ...over });

describe("classifyRequest", () => {
  it("caches same-origin static chunks", () => {
    expect(req(`${origin}/_next/static/chunks/a.js`)).toBe("static");
  });
  it("bypasses non-GET", () => {
    expect(req(`${origin}/_next/static/chunks/a.js`, { method: "POST" })).toBe("bypass");
  });
  it("treats icons, manifest and offline as assets", () => {
    expect(req(`${origin}/icon-192.png`)).toBe("asset");
    expect(req(`${origin}/manifest.webmanifest`)).toBe("asset");
    expect(req(`${origin}/offline`)).toBe("asset");
  });
  it("navigations are navigate", () => {
    expect(req(`${origin}/home`, { mode: "navigate" })).toBe("navigate");
  });
  it("bypasses RSC requests", () => {
    expect(req(`${origin}/home?_rsc=abc`)).toBe("bypass");
    expect(req(`${origin}/home`, { headers: { rsc: "1" } })).toBe("bypass");
    expect(req(`${origin}/home`, { mode: "navigate", headers: { RSC: "1" } })).toBe("bypass");
  });
  it("bypasses api and other origins", () => {
    expect(req(`${origin}/api/push/dispatch`)).toBe("bypass");
    expect(req("https://x.supabase.co/rest/v1/profiles")).toBe("bypass");
    expect(req("https://x.supabase.co/_next/static/a.js")).toBe("bypass");
  });
});

describe("staleCacheNames", () => {
  it("returns old vv18 caches only", () => {
    expect(staleCacheNames(["vv18-static-v0", "vv18-static-v1", "other"], "vv18-static-v1")).toEqual([
      "vv18-static-v0",
    ]);
  });
});

describe("extractStaticUrls", () => {
  it("extracts unique /_next/static urls from html, ignoring others", () => {
    const html =
      '<link rel="stylesheet" href="/_next/static/css/a.css?x=1&amp;y=2"/>' +
      '<script src="/_next/static/chunks/b.js" async></script>' +
      '<script>self.__next_f.push([1,"\\"/_next/static/chunks/b.js\\" /_next/static/media/f.woff2\\"])</script>' +
      '<a href="/home">x</a><img src="/icon-192.png"/>';
    expect(extractStaticUrls(html)).toEqual([
      "/_next/static/css/a.css?x=1&y=2",
      "/_next/static/chunks/b.js",
      "/_next/static/media/f.woff2",
    ]);
  });
  it("returns [] when there are none", () => {
    expect(extractStaticUrls("<p>hi</p>")).toEqual([]);
  });
});

describe("isCacheableStatic", () => {
  it("caches when no header or immutable", () => {
    expect(isCacheableStatic(null)).toBe(true);
    expect(isCacheableStatic("public, max-age=31536000, immutable")).toBe(true);
  });
  it("does not cache no-cache or no-store (next dev)", () => {
    expect(isCacheableStatic("no-cache, must-revalidate")).toBe(false);
    expect(isCacheableStatic("no-store")).toBe(false);
  });
});

describe("precache vs asset lists", () => {
  it("leaves the large icons out of the install precache but still classifies them as assets", () => {
    expect(SW_PRECACHE_PATHS).not.toContain("/icon-512.png");
    expect(SW_PRECACHE_PATHS).not.toContain("/icon-maskable-512.png");
    expect(SW_PRECACHE_PATHS).toContain("/offline");
    expect(SW_ASSET_PATHS).toContain("/icon-512.png");
    expect(SW_ASSET_PATHS).toContain("/icon-maskable-512.png");
    expect(req(`${origin}/icon-512.png`)).toBe("asset");
    expect(req(`${origin}/icon-maskable-512.png`)).toBe("asset");
  });
});

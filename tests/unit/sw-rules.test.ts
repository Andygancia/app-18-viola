import { describe, expect, it } from "vitest";
import { classifyRequest, staleCacheNames } from "@/lib/sw/rules";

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

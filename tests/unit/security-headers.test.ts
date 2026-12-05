import { describe, expect, it } from "vitest";
import config from "../../next.config";

describe("security headers", () => {
  it("applies the five security headers to every route", async () => {
    const entries = await config.headers!();
    expect(entries).toEqual([
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "geolocation=(), microphone=()" },
        ],
      },
    ]);
  });
});

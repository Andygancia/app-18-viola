import { describe, expect, it } from "vitest";
import { formatRemaining, remainingMs } from "@/lib/time/remaining";

describe("formatRemaining", () => {
  it("expired", () => {
    expect(formatRemaining(0)).toBe("Scaduta");
    expect(formatRemaining(-5)).toBe("Scaduta");
  });
  it("m:ss under an hour, rounding up", () => {
    expect(formatRemaining(59_001)).toBe("1:00");
    expect(formatRemaining(14 * 60_000 + 59_000)).toBe("14:59");
  });
  it("h:mm:ss from an hour", () => {
    expect(formatRemaining(3_723_000)).toBe("1:02:03");
  });
});

describe("remainingMs", () => {
  const now = Date.parse("2026-12-01T20:00:00Z");
  it("computes remaining", () => {
    expect(remainingMs("2026-12-01T20:10:00Z", now, 0)).toBe(600_000);
    expect(remainingMs("2026-12-01T20:10:00Z", now, 60_000)).toBe(540_000);
  });
  it("never negative", () => {
    expect(remainingMs("2026-12-01T19:00:00Z", now, 0)).toBe(0);
  });
});

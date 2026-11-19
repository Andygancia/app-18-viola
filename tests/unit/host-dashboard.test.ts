import { describe, expect, it } from "vitest";
import { minutesUntil } from "@/lib/host/dashboard";

const now = new Date("2026-11-19T20:00:00Z");

describe("minutesUntil", () => {
  it("rounds up partial minutes", () => {
    expect(minutesUntil(new Date(now.getTime() + 90_000).toISOString(), now)).toBe(2);
  });
  it("is 0 for now", () => {
    expect(minutesUntil(now.toISOString(), now)).toBe(0);
  });
  it("never goes negative", () => {
    expect(minutesUntil(new Date(now.getTime() - 5 * 60_000).toISOString(), now)).toBe(0);
  });
});

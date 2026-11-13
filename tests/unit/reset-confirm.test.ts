import { describe, expect, it } from "vitest";
import { isResetConfirmed } from "@/lib/evenings/reset";

describe("isResetConfirmed", () => {
  it("accepts RESET, trimmed", () => {
    expect(isResetConfirmed("RESET")).toBe(true);
    expect(isResetConfirmed("  RESET\n")).toBe(true);
  });
  it("rejects anything else", () => {
    for (const t of ["", "reset", "Reset", "RESET!", "RE SET", "RESETRESET"]) {
      expect(isResetConfirmed(t)).toBe(false);
    }
  });
});

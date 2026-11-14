import { describe, expect, it } from "vitest";
import { normalizeNickname, validateNickname } from "@/lib/profile/nickname";

describe("normalizeNickname", () => {
  it("collapses inner whitespace", () => {
    expect(normalizeNickname("Pi   ppo")).toBe("Pi ppo");
  });
  it("trims", () => {
    expect(normalizeNickname("\t Pippo \n")).toBe("Pippo");
  });
});

describe("validateNickname", () => {
  it("accepts and trims", () => {
    expect(validateNickname("  Pippo  ")).toEqual({ ok: true, value: "Pippo" });
  });
  it("rejects one character", () => {
    expect(validateNickname("a")).toEqual({ ok: false, error: "length" });
  });
  it("rejects 21 characters", () => {
    expect(validateNickname("x".repeat(21))).toEqual({ ok: false, error: "length" });
  });
  it("accepts 2 and 20 characters", () => {
    expect(validateNickname("ab")).toEqual({ ok: true, value: "ab" });
    expect(validateNickname("x".repeat(20))).toEqual({ ok: true, value: "x".repeat(20) });
  });
  it("counts length after trimming", () => {
    expect(validateNickname("   a   ")).toEqual({ ok: false, error: "length" });
  });
});

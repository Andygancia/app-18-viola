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

// Mirrors the profiles_nickname_check constraint in 0014 (btrim trims only ASCII spaces there).
function satisfiesDbCheck(v: string): boolean {
  const len = Array.from(v).length;
  return (
    v === v.replace(/^ +| +$/g, "") &&
    len >= 2 &&
    len <= 20 &&
    !/\p{Cc}/u.test(v) &&
    !/\s\s/.test(v)
  );
}

describe("normalizeNickname control characters", () => {
  it("strips control characters and turns control whitespace into one space", () => {
    expect(normalizeNickname("Pi\u0000p\u0007po")).toBe("Pippo");
    expect(normalizeNickname("Pi\tppo")).toBe("Pi ppo");
    expect(normalizeNickname("Pi \u0001 ppo")).toBe("Pi ppo");
    expect(normalizeNickname("\u0001 Pippo \u007f")).toBe("Pippo");
    expect(normalizeNickname("Pi\u0085ppo")).toBe("Pippo");
  });
  it("valid output always satisfies the DB check", () => {
    const samples = [
      "  Pi   ppo ",
      "a\u0000\u0000b",
      " Pippo ",
      "x　　y",
      "\r\nPippo\r\n",
      "Pi \u0001 \u0002 ppo",
      "​ok​",
    ];
    for (const s of samples) {
      const r = validateNickname(s);
      if (r.ok) expect(satisfiesDbCheck(r.value), JSON.stringify(r.value)).toBe(true);
    }
  });
});

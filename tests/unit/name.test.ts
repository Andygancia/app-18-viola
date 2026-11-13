import { describe, expect, it } from "vitest";
import { generatePin, normalizeName } from "@/lib/auth/name";
import { pinToPassword, validatePin } from "@/lib/auth/credentials";

describe("normalizeName", () => {
  it("normalizes spaces, case and accents", () => {
    expect(normalizeName("  Marco   Rossi ")).toBe("marco rossi");
    expect(normalizeName("Nicolò")).toBe("nicolo");
    expect(normalizeName("ÉLISA")).toBe("elisa");
  });
  it("rejects empty and too long", () => {
    expect(normalizeName("   ")).toBeNull();
    expect(normalizeName("a".repeat(41))).toBeNull();
    expect(normalizeName("a".repeat(40))).toBe("a".repeat(40));
  });
});

describe("generatePin", () => {
  it("returns 4 digits", () => {
    expect(generatePin(new Set())).toMatch(/^\d{4}$/);
  });
  it("finds the only free pin", () => {
    const taken = new Set<string>();
    for (let i = 0; i < 10000; i++) taken.add(String(i).padStart(4, "0"));
    taken.delete("0042");
    expect(generatePin(taken)).toBe("0042");
  });
  it("throws when none left", () => {
    const taken = new Set<string>();
    for (let i = 0; i < 10000; i++) taken.add(String(i).padStart(4, "0"));
    expect(() => generatePin(taken)).toThrow("no_pins_left");
  });
});

describe("pin helpers", () => {
  it("validates 4 digits only", () => {
    expect(validatePin("0123")).toBe(true);
    expect(validatePin("123")).toBe(false);
    expect(validatePin("12345")).toBe(false);
    expect(validatePin("12a4")).toBe(false);
  });
  it("derives the password", () => {
    process.env.PIN_PEPPER = "unit-pepper";
    const a = pinToPassword("0123", "g_abc");
    expect(a).toMatch(/^festa-pin-[0-9a-f]{32}$/);
    expect(pinToPassword("0123", "g_abc")).toBe(a);
    expect(pinToPassword("0124", "g_abc")).not.toBe(a);
    expect(pinToPassword("0123", "g_abd")).not.toBe(a);
  });
  it("requires PIN_PEPPER at call time", () => {
    const prev = process.env.PIN_PEPPER;
    delete process.env.PIN_PEPPER;
    expect(() => pinToPassword("0123", "g_abc")).toThrow(/PIN_PEPPER/);
    process.env.PIN_PEPPER = prev;
  });
});

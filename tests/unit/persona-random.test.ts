import { describe, expect, it } from "vitest";
import { hasPersonaRandom, resolvePersonaRandom } from "@/lib/missions/persona-random";

describe("persona-random", () => {
  it("replaces the token with the name", () => {
    expect(resolvePersonaRandom("Selfie con /persona-random", "Marta")).toBe("Selfie con Marta");
  });
  it("is case-insensitive", () => {
    expect(resolvePersonaRandom("Selfie con /Persona-Random", "Marta")).toBe("Selfie con Marta");
  });
  it("replaces every occurrence with the same name", () => {
    expect(resolvePersonaRandom("/persona-random e /PERSONA-random", "Marta")).toBe("Marta e Marta");
  });
  it("resolves to fallback when id missing", () => {
    expect(resolvePersonaRandom("x /persona-random", null)).toBe("x una persona a caso");
  });
  it("keeps special replacement patterns in names literal", () => {
    expect(resolvePersonaRandom("x /persona-random", "$& $1")).toBe("x $& $1");
  });
  it("returns text without token unchanged, and null for null", () => {
    expect(resolvePersonaRandom("Ciao", "Marta")).toBe("Ciao");
    expect(resolvePersonaRandom(null, "Marta")).toBeNull();
  });
  it("hasPersonaRandom detects the token", () => {
    expect(hasPersonaRandom("a /Persona-Random b")).toBe(true);
    expect(hasPersonaRandom("a persona random")).toBe(false);
    expect(hasPersonaRandom(null)).toBe(false);
  });
});

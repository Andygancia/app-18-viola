import { describe, expect, it } from "vitest";
import { normalizeTextProof, TEXT_PROOF_MAX } from "@/lib/missions/text-proof";

describe("normalizeTextProof", () => {
  it("trims", () => expect(normalizeTextProof("  ciao ")).toBe("ciao"));
  it("rejects empty-ish input", () => {
    for (const v of ["   ", "", null, undefined]) expect(normalizeTextProof(v)).toBeNull();
  });
  it("accepts up to the max", () => {
    expect(TEXT_PROOF_MAX).toBe(500);
    expect(normalizeTextProof("a".repeat(500))).toBe("a".repeat(500));
  });
  it("rejects over the max", () => expect(normalizeTextProof("a".repeat(501))).toBeNull());
});

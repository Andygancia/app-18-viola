import { describe, expect, it } from "vitest";
import { CHALLENGE_TTL_MS, isChallengeValid } from "@/lib/auth/passkey";

describe("isChallengeValid", () => {
  const expiresAt = new Date("2026-01-01T12:00:00.000Z");

  it("is valid 1 ms before expiry", () => {
    expect(isChallengeValid(expiresAt, new Date(expiresAt.getTime() - 1))).toBe(true);
  });

  it("is invalid exactly at expiry", () => {
    expect(isChallengeValid(expiresAt, expiresAt)).toBe(false);
  });

  it("is invalid after expiry", () => {
    expect(isChallengeValid(expiresAt, new Date(expiresAt.getTime() + 1))).toBe(false);
  });

  it("TTL is 5 minutes", () => {
    expect(CHALLENGE_TTL_MS).toBe(300000);
  });
});

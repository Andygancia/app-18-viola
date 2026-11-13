import { describe, expect, it } from "vitest";
import {
  normalizeUsername,
  usernameToEmail,
  validatePin,
} from "@/lib/auth/credentials";

describe("credentials", () => {
  it("normalizes usernames", () => {
    expect(normalizeUsername("  Marco_R ")).toBe("marco_r");
    expect(normalizeUsername("ab")).toBeNull();
    expect(normalizeUsername("marco rossi")).toBeNull();
    expect(normalizeUsername("a".repeat(21))).toBeNull();
  });
  it("validates PINs", () => {
    expect(validatePin("123456")).toBe(true);
    expect(validatePin("12345")).toBe(false);
    expect(validatePin("12a456")).toBe(false);
  });
  it("derives the email", () => {
    expect(usernameToEmail("marco")).toBe("marco@ospiti.festa.local");
  });
});

import { describe, expect, it } from "vitest";
import { usernameToEmail, validateHostCode, validateLoginCode } from "@/lib/auth/credentials";

describe("credentials", () => {
  it("derives the email", () => {
    expect(usernameToEmail("marco")).toBe("marco@ospiti.festa.local");
  });
});

describe("login codes", () => {
  it("accepts 4 or 8 digits for login", () => {
    expect(validateLoginCode("0123")).toBe(true);
    expect(validateLoginCode("01234567")).toBe(true);
    for (const bad of ["12345", "123456789", "12a4", ""]) expect(validateLoginCode(bad)).toBe(false);
  });
  it("accepts only 8 digits for the host code", () => {
    expect(validateHostCode("01234567")).toBe(true);
    for (const bad of ["0123", "123456789", "1234567a"]) expect(validateHostCode(bad)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/credentials";

describe("credentials", () => {
  it("derives the email", () => {
    expect(usernameToEmail("marco")).toBe("marco@ospiti.festa.local");
  });
});

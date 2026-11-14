import { describe, expect, it } from "vitest";
import { guestLabel } from "../../src/lib/profile/label";

describe("guestLabel", () => {
  it("adds the nickname in parentheses", () => {
    expect(guestLabel("Marco Rossi", "Pippo")).toBe("Marco Rossi (Pippo)");
  });
  it("is the real name without a nickname", () => {
    expect(guestLabel("Marco Rossi", null)).toBe("Marco Rossi");
  });
});

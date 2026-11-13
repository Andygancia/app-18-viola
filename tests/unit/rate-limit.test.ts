import { describe, expect, it } from "vitest";
import { isRateLimitError } from "@/lib/auth/rate-limit";

describe("isRateLimitError", () => {
  it("detects 429 and rate-limit codes", () => {
    expect(isRateLimitError({ status: 429 })).toBe(true);
    expect(isRateLimitError({ code: "over_request_rate_limit" })).toBe(true);
    expect(isRateLimitError({ code: "over_email_send_rate_limit" })).toBe(true);
  });
  it("ignores other errors", () => {
    expect(isRateLimitError({ status: 400, code: "invalid_credentials" })).toBe(false);
    expect(isRateLimitError(null)).toBe(false);
  });
});

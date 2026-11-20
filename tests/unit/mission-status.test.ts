import { describe, expect, it } from "vitest";
import { deriveMissionStatus } from "@/lib/missions/status";

const sub = (status: "pending" | "approved" | "rejected" | "voting", created_at: string) => ({
  status,
  created_at,
});

describe("deriveMissionStatus", () => {
  it("is todo with no submissions", () => {
    expect(deriveMissionStatus([])).toBe("todo");
  });
  it("is voting while the vote is open", () => {
    expect(deriveMissionStatus([{ status: "voting", created_at: "2026-11-13T10:00:00Z" }])).toBe("voting");
  });
  it("uses the most recent submission", () => {
    expect(
      deriveMissionStatus([
        sub("rejected", "2026-11-13T10:00:00Z"),
        sub("pending", "2026-11-13T11:00:00Z"),
      ]),
    ).toBe("pending");
    expect(
      deriveMissionStatus([
        sub("pending", "2026-11-13T11:00:00Z"),
        sub("rejected", "2026-11-13T10:00:00Z"),
      ]),
    ).toBe("pending");
  });
  it("maps approved and rejected", () => {
    expect(deriveMissionStatus([sub("approved", "2026-11-13T10:00:00Z")])).toBe("approved");
    expect(deriveMissionStatus([sub("rejected", "2026-11-13T10:00:00Z")])).toBe("rejected");
  });
});

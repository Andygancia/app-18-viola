import { describe, expect, it } from "vitest";
import { nextAudienceSelection } from "@/lib/missions/audience";

describe("nextAudienceSelection", () => {
  it("does not carry ticks between only and except", () => {
    expect(nextAudienceSelection("except", { audience: "only", userIds: ["a", "b"] }, ["a", "b"])).toEqual([]);
  });
  it("restores saved ids when returning to the saved audience", () => {
    expect(nextAudienceSelection("only", { audience: "only", userIds: ["a", "b"] }, [])).toEqual(["a", "b"]);
  });
  it("keeps current selection when switching to all", () => {
    expect(nextAudienceSelection("all", { audience: "all", userIds: [] }, ["c"])).toEqual(["c"]);
  });
});

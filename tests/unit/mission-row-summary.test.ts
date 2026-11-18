import { describe, expect, it } from "vitest";
import { missionRowSummary } from "@/lib/missions/row-summary";

const guests = [{ id: "g1", display_name: "Anna" }];

describe("missionRowSummary", () => {
  it("uses title and points", () => {
    expect(
      missionRowSummary({ kind: "individual", title: "Foto", points: 10, active: true, target_user_id: null }, guests),
    ).toEqual({ title: "Foto", target: null, points: "10 pt", inactive: false });
  });

  it("falls back to Missione for empty title", () => {
    expect(
      missionRowSummary({ kind: "individual", title: "  ", points: 5, active: true, target_user_id: null }, guests).title,
    ).toBe("Missione");
  });

  it("shows target name for specific", () => {
    expect(
      missionRowSummary({ kind: "specific", title: "X", points: 5, active: true, target_user_id: "g1" }, guests).target,
    ).toBe("Anna");
  });

  it("missing target guest gives null", () => {
    expect(
      missionRowSummary({ kind: "specific", title: "X", points: 5, active: true, target_user_id: "gX" }, guests).target,
    ).toBeNull();
  });

  it("ignores target for non-specific", () => {
    expect(
      missionRowSummary({ kind: "group", title: "X", points: 5, active: true, target_user_id: "g1" }, guests).target,
    ).toBeNull();
  });

  it("marks inactive", () => {
    expect(
      missionRowSummary({ kind: "individual", title: "X", points: 5, active: false, target_user_id: null }, guests).inactive,
    ).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { effectiveTrip, splitShuttle, type ShuttleRow } from "@/lib/access/shuttle";

function row(p: Partial<ShuttleRow> & { id: string; display_name: string }): ShuttleRow {
  return {
    nickname: null, checked_in_at: null, shuttle_out: false, shuttle_back: false,
    back_boarded_at: null, ...p,
  };
}

describe("splitShuttle", () => {
  it("returns null for none", () => {
    expect(splitShuttle("none", [row({ id: "a", display_name: "A", shuttle_out: true })])).toBeNull();
  });

  it("out: filters on shuttle_out, done = checked in", () => {
    const rows = [
      row({ id: "1", display_name: "Anna", shuttle_out: true, checked_in_at: "2026-01-01T00:00:00Z" }),
      row({ id: "2", display_name: "Bruno", shuttle_out: true }),
      row({ id: "3", display_name: "Carla", shuttle_back: true }),
    ];
    expect(splitShuttle("out", rows)).toEqual({
      done: [{ id: "1", label: "Anna" }],
      pending: [{ id: "2", label: "Bruno" }],
    });
  });

  it("back: filters on shuttle_back, done = boarded", () => {
    const rows = [
      row({ id: "1", display_name: "Anna", shuttle_back: true, back_boarded_at: "2026-01-01T00:00:00Z" }),
      row({ id: "2", display_name: "Bruno", shuttle_back: true, checked_in_at: "2026-01-01T00:00:00Z" }),
      row({ id: "3", display_name: "Carla", shuttle_out: true, back_boarded_at: "2026-01-01T00:00:00Z" }),
    ];
    expect(splitShuttle("back", rows)).toEqual({
      done: [{ id: "1", label: "Anna" }],
      pending: [{ id: "2", label: "Bruno" }],
    });
  });

  it("labels include the nickname and sort in Italian order", () => {
    const rows = [
      row({ id: "1", display_name: "Zeno", shuttle_out: true }),
      row({ id: "2", display_name: "Èva", nickname: "Eve", shuttle_out: true }),
      row({ id: "3", display_name: "Anna", shuttle_out: true }),
    ];
    expect(splitShuttle("out", rows)!.pending.map((r) => r.label)).toEqual([
      "Anna", "Èva (Eve)", "Zeno",
    ]);
  });
});

describe("effectiveTrip", () => {
  const at = "2026-05-17T00:00:00.000Z";
  const before = new Date("2026-05-16T23:59:59.000Z");
  const exact = new Date(at);
  const after = new Date("2026-05-17T00:00:01.000Z");
  it("auto: out without a return time", () => {
    expect(effectiveTrip("auto", null, after)).toBe("out");
  });
  it("auto: out before, back at and after the return time", () => {
    expect(effectiveTrip("auto", at, before)).toBe("out");
    expect(effectiveTrip("auto", at, exact)).toBe("back");
    expect(effectiveTrip("auto", at, after)).toBe("back");
  });
  it("manual modes ignore the return time", () => {
    for (const m of ["none", "out", "back"] as const) {
      expect(effectiveTrip(m, at, after)).toBe(m);
      expect(effectiveTrip(m, null, before)).toBe(m);
    }
  });
});

import { describe, expect, it } from "vitest";
import { formatRomeHmDm, romeLocalToUtcIso, utcIsoToRomeLocal } from "@/lib/access/rome-time";

describe("rome-time", () => {
  it("converts CEST (UTC+2)", () => {
    expect(romeLocalToUtcIso("2026-05-17T01:30")).toBe("2026-05-16T23:30:00.000Z");
  });
  it("converts CET (UTC+1)", () => {
    expect(romeLocalToUtcIso("2026-01-10T01:30")).toBe("2026-01-10T00:30:00.000Z");
  });
  it("round trips", () => {
    for (const l of ["2026-05-17T01:30", "2026-01-10T01:30", "2026-12-31T23:59", "2026-03-29T04:00"]) {
      expect(utcIsoToRomeLocal(romeLocalToUtcIso(l)!)).toBe(l);
    }
    expect(utcIsoToRomeLocal("2026-05-16T23:30:00.000Z")).toBe("2026-05-17T01:30");
    expect(utcIsoToRomeLocal("2026-01-10T00:30:00.000Z")).toBe("2026-01-10T01:30");
  });
  it("returns null for invalid input", () => {
    for (const bad of ["", "abc", "2026-13-01T10:00", "2026-02-30T10:00", "2026-05-17T25:00", "2026-05-17", "2026-05-17T10:00:00"]) {
      expect(romeLocalToUtcIso(bad)).toBeNull();
    }
  });
  it("formats hm and dm in Rome time", () => {
    expect(formatRomeHmDm("2026-05-16T23:30:00.000Z")).toEqual({ hm: "01:30", dm: "17/05" });
    expect(formatRomeHmDm("2026-01-10T00:30:00.000Z")).toEqual({ hm: "01:30", dm: "10/01" });
  });
});

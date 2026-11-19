import { describe, expect, it } from "vitest";
import { percent, romeHHmm, SHUTTLE_LABEL, untilLabel } from "@/lib/host/dashboard-view";

describe("dashboard view helpers", () => {
  it("formats HH:mm in Europe/Rome (winter and summer time)", () => {
    expect(romeHHmm("2026-11-19T20:05:00Z")).toBe("21:05");
    expect(romeHHmm("2026-07-01T22:30:00Z")).toBe("00:30");
  });

  it("computes a bounded percentage without dividing by zero", () => {
    expect(percent(3, 0)).toBe(0);
    expect(percent(1, 3)).toBe(33);
    expect(percent(5, 4)).toBe(100);
  });

  it("labels the time until the next mission", () => {
    expect(untilLabel(0)).toBe("ora");
    expect(untilLabel(12)).toBe("tra 12 min");
  });

  it("labels every shuttle mode", () => {
    expect(SHUTTLE_LABEL).toEqual({ auto: "Automatico", out: "Andata", back: "Ritorno", none: "Nessuna" });
  });
});

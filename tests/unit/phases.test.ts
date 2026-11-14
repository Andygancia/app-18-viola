import { describe, expect, it } from "vitest";
import { PHASES, phaseStatus } from "@/lib/phases";

describe("phaseStatus", () => {
  it("orders the three phases", () => {
    expect(PHASES).toEqual(["arrival", "missions", "finished"]);
  });
  it("marks earlier phases done, the current one current, later ones upcoming", () => {
    expect(PHASES.map((p) => phaseStatus(p, "arrival"))).toEqual(["current", "upcoming", "upcoming"]);
    expect(PHASES.map((p) => phaseStatus(p, "missions"))).toEqual(["done", "current", "upcoming"]);
    expect(PHASES.map((p) => phaseStatus(p, "finished"))).toEqual(["done", "done", "current"]);
  });
});

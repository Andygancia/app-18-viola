import { describe, expect, it } from "vitest";
import { fitWithin } from "@/lib/images/compress";

describe("fitWithin", () => {
  it("scales landscape to the max side", () => {
    expect(fitWithin(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
  });
  it("scales portrait to the max side", () => {
    expect(fitWithin(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("does not enlarge", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
  it("rounds to integers", () => {
    expect(fitWithin(1601, 1, 1600)).toEqual({ width: 1600, height: 1 });
  });
});

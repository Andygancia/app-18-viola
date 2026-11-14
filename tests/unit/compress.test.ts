import { describe, expect, it } from "vitest";
import { centerSquare, fitWithin } from "@/lib/images/compress";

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

describe("centerSquare", () => {
  it("crops the middle of a landscape image", () => {
    expect(centerSquare(4032, 3024)).toEqual({ sx: 504, sy: 0, side: 3024 });
  });
  it("crops the middle of a portrait image", () => {
    expect(centerSquare(3024, 4032)).toEqual({ sx: 0, sy: 504, side: 3024 });
  });
  it("keeps a square image whole", () => {
    expect(centerSquare(600, 600)).toEqual({ sx: 0, sy: 0, side: 600 });
  });
});

import { describe, expect, it } from "vitest";
import { rankRows } from "../../src/lib/evenings/save";

describe("rankRows", () => {
  it("ties share the position and skip the next one", () => {
    expect(rankRows([{ points: 30 }, { points: 20 }, { points: 20 }, { points: 10 }])).toEqual([
      1, 2, 2, 4,
    ]);
  });
  it("empty input", () => {
    expect(rankRows([])).toEqual([]);
  });
  it("all zero", () => {
    expect(rankRows([{ points: 0 }, { points: 0 }])).toEqual([1, 1]);
  });
});

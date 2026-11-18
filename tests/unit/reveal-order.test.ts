import { describe, expect, it } from "vitest";
import {
  frozenRows,
  isRevealed,
  revealDelayMs,
  splitColumns,
  stepRevealed,
} from "@/lib/vv/reveal-order";

describe("isRevealed", () => {
  it("reveals nothing at 0", () => {
    for (let p = 1; p <= 20; p++) expect(isRevealed(p, 0, 20)).toBe(false);
  });

  it("reveals only the last place at 1", () => {
    expect(isRevealed(20, 1, 20)).toBe(true);
    expect(isRevealed(19, 1, 20)).toBe(false);
  });

  it("reveals 4..20 but not 3 at 17", () => {
    expect(isRevealed(4, 17, 20)).toBe(true);
    expect(isRevealed(20, 17, 20)).toBe(true);
    expect(isRevealed(3, 17, 20)).toBe(false);
  });

  it("reveals the winner at 20", () => {
    expect(isRevealed(1, 20, 20)).toBe(true);
  });

  it("works with two players", () => {
    expect(isRevealed(2, 1, 2)).toBe(true);
    expect(isRevealed(1, 1, 2)).toBe(false);
  });
});

describe("stepRevealed", () => {
  it("clamps at both ends", () => {
    expect(stepRevealed(0, 20, -1)).toBe(0);
    expect(stepRevealed(20, 20, 1)).toBe(20);
    expect(stepRevealed(0, 0, 1)).toBe(0);
  });

  it("steps forward and back", () => {
    expect(stepRevealed(5, 20, 1)).toBe(6);
    expect(stepRevealed(5, 20, -1)).toBe(4);
  });
});

describe("revealDelayMs", () => {
  it.each([
    [20, 600],
    [6, 600],
    [5, 1200],
    [4, 1500],
    [3, 2000],
    [2, 2000],
    [1, 2500],
  ])("position %i waits %i ms", (position, ms) => {
    expect(revealDelayMs(position)).toBe(ms);
  });
});

describe("splitColumns", () => {
  it("gives the left column the extra item", () => {
    const rest = Array.from({ length: 17 }, (_, i) => i + 1);
    const [left, right] = splitColumns(rest);
    expect(left).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(right).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
  });

  it("handles one and zero items", () => {
    expect(splitColumns([1])).toEqual([[1], []]);
    expect(splitColumns([])).toEqual([[], []]);
  });
});

describe("frozenRows", () => {
  const a = ["a1", "a2", "a3", "a4", "a5"];
  const b = ["b1", "b2", "b3", "b4", "b5"];

  it("keeps the frozen rows while still revealing", () => {
    expect(frozenRows(a, b, 3)).toBe(a);
  });

  it("switches to the latest rows once everything is revealed", () => {
    expect(frozenRows(a, b, 5)).toBe(b);
  });
});

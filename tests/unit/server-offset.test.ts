import { beforeEach, describe, expect, it } from "vitest";
import { noteServerOffset, resetServerOffset } from "@/lib/client/use-server-now";

describe("noteServerOffset", () => {
  beforeEach(() => resetServerOffset());

  it("uses the first sample as is", () => {
    expect(noteServerOffset(-1200)).toBe(-1200);
  });

  it("ignores an older serverNow from a cached tab (smaller sample)", () => {
    noteServerOffset(500); // fresh render: server 500 ms ahead
    expect(noteServerOffset(500 - 45_000)).toBe(500); // tab cached 45 s ago
  });

  it("moves to a fresher sample", () => {
    noteServerOffset(-40_000); // first render came from a cached tab
    expect(noteServerOffset(300)).toBe(300); // router.refresh brings a fresh one
  });
});

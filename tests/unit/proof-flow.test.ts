import { describe, expect, it } from "vitest";
import { proofFlowOpen } from "@/lib/missions/proof-flow";

const idle = { previewOpen: false, sending: false, success: false, finalError: false };

describe("proofFlowOpen", () => {
  it("is closed when idle", () => {
    expect(proofFlowOpen(idle)).toBe(false);
  });

  it("is open while previewing, sending or on the success screen", () => {
    expect(proofFlowOpen({ ...idle, previewOpen: true })).toBe(true);
    expect(proofFlowOpen({ ...idle, sending: true })).toBe(true);
    expect(proofFlowOpen({ ...idle, success: true })).toBe(true);
  });

  it("keeps a final error on screen inside the photo preview", () => {
    expect(proofFlowOpen({ ...idle, previewOpen: true, finalError: true })).toBe(true);
  });

  it("releases the screen on a final error without a preview (no-photo missions)", () => {
    expect(proofFlowOpen({ ...idle, finalError: true })).toBe(false);
  });
});

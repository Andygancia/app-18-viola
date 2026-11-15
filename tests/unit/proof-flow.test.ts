import { describe, expect, it } from "vitest";
import { proofFlowOpen } from "@/lib/missions/proof-flow";

const idle = { previewOpen: false, sending: false, success: false };

describe("proofFlowOpen", () => {
  it("is closed when idle", () => {
    expect(proofFlowOpen(idle)).toBe(false);
  });

  it("is open while previewing, sending or on the success screen", () => {
    expect(proofFlowOpen({ ...idle, previewOpen: true })).toBe(true);
    expect(proofFlowOpen({ ...idle, sending: true })).toBe(true);
    expect(proofFlowOpen({ ...idle, success: true })).toBe(true);
  });

  it("a final error without a preview (no-photo missions) leaves only idle state, so the flow is closed", () => {
    // After a final error: no preview, not sending, no success.
    expect(proofFlowOpen({ previewOpen: false, sending: false, success: false })).toBe(false);
  });

  it("a final error inside the photo preview keeps the flow open while the preview stays", () => {
    expect(proofFlowOpen({ ...idle, previewOpen: true })).toBe(true);
  });
});

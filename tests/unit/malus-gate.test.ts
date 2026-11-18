import { beforeEach, describe, expect, it, vi } from "vitest";

let setMalusPending: typeof import("@/lib/vv/malus-gate").setMalusPending;
let getMalusPending: typeof import("@/lib/vv/malus-gate").getMalusPending;
let subscribeMalusPending: typeof import("@/lib/vv/malus-gate").subscribeMalusPending;

beforeEach(async () => {
  vi.resetModules();
  ({ setMalusPending, getMalusPending, subscribeMalusPending } = await import("@/lib/vv/malus-gate"));
});

describe("malus gate", () => {
  it("defaults to false", () => {
    expect(getMalusPending()).toBe(false);
  });

  it("notifies once per change", () => {
    const cb = vi.fn();
    subscribeMalusPending(cb);
    setMalusPending(true);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(getMalusPending()).toBe(true);
    setMalusPending(true);
    expect(cb).toHaveBeenCalledTimes(1);
    setMalusPending(false);
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it("stops notifying after unsubscribe", () => {
    const cb = vi.fn();
    const off = subscribeMalusPending(cb);
    off();
    setMalusPending(true);
    expect(cb).not.toHaveBeenCalled();
  });
});

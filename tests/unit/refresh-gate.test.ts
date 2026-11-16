import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDebouncedRefresh, shouldRefreshOnVisible, shouldAutoRefresh } from "@/lib/vv/refresh-gate";

describe("createDebouncedRefresh", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("collapses 3 triggers within 500 ms into one call 500 ms after the last", () => {
    const refresh = vi.fn();
    const d = createDebouncedRefresh(refresh);
    d.trigger();
    vi.advanceTimersByTime(200);
    d.trigger();
    vi.advanceTimersByTime(200);
    d.trigger();
    vi.advanceTimersByTime(499);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("fires twice for triggers 600 ms apart", () => {
    const refresh = vi.fn();
    const d = createDebouncedRefresh(refresh);
    d.trigger();
    vi.advanceTimersByTime(600);
    d.trigger();
    vi.advanceTimersByTime(600);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("cancel drops the pending call", () => {
    const refresh = vi.fn();
    const d = createDebouncedRefresh(refresh);
    d.trigger();
    d.cancel();
    vi.advanceTimersByTime(1000);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("shouldRefreshOnVisible", () => {
  it("needs a recorded hide time and more than 30 s hidden", () => {
    expect(shouldRefreshOnVisible(null, 1000)).toBe(false);
    expect(shouldRefreshOnVisible(0, 29999)).toBe(false);
    expect(shouldRefreshOnVisible(0, 30001)).toBe(true);
  });
});

describe("shouldAutoRefresh", () => {
  it("always refreshes when not pausing while hidden", () => {
    expect(shouldAutoRefresh(false, "hidden")).toBe(true);
    expect(shouldAutoRefresh(false, "visible")).toBe(true);
  });
  it("skips hidden pages when pausing", () => {
    expect(shouldAutoRefresh(true, "hidden")).toBe(false);
    expect(shouldAutoRefresh(true, "visible")).toBe(true);
  });
});

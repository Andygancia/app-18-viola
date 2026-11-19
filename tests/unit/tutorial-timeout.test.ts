import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CallTimeoutError, withTimeout } from "@/lib/tutorial/timeout";

describe("withTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("passes the result through when the call settles in time", async () => {
    await expect(withTimeout(Promise.resolve(7), 1000)).resolves.toBe(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes a rejection through", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 1000)).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects with CallTimeoutError when the call never settles", async () => {
    const p = withTimeout(new Promise<never>(() => {}), 1000);
    const assertion = expect(p).rejects.toBeInstanceOf(CallTimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("does not reject before the limit", async () => {
    let settled = false;
    void withTimeout(new Promise<never>(() => {}), 1000).catch(() => (settled = true));
    await vi.advanceTimersByTimeAsync(999);
    expect(settled).toBe(false);
  });
});

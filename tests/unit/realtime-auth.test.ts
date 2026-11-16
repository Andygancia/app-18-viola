import { describe, expect, it, vi } from "vitest";
import { ensureRealtimeAuth } from "@/lib/supabase/realtime";

describe("ensureRealtimeAuth", () => {
  it("calls realtime.setAuth once, with no argument", async () => {
    const setAuth = vi.fn().mockResolvedValue(undefined);
    await ensureRealtimeAuth({ realtime: { setAuth } } as never);
    expect(setAuth).toHaveBeenCalledTimes(1);
    expect(setAuth).toHaveBeenCalledWith();
  });

  it("waits for setAuth before resolving", async () => {
    let release!: () => void;
    const setAuth = vi.fn(() => new Promise<void>((r) => (release = r)));
    const done = vi.fn();
    const p = ensureRealtimeAuth({ realtime: { setAuth } } as never).then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    release();
    await p;
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("resolves even if setAuth rejects", async () => {
    const setAuth = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(ensureRealtimeAuth({ realtime: { setAuth } } as never)).resolves.toBeUndefined();
  });

  it("resolves even if setAuth throws synchronously", async () => {
    const setAuth = vi.fn(() => {
      throw new Error("sync");
    });
    await expect(ensureRealtimeAuth({ realtime: { setAuth } } as never)).resolves.toBeUndefined();
  });
});

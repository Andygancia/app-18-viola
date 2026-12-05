import { describe, expect, it } from "vitest";
import { lockState, rawLockState } from "@/lib/auth/lockout";

const now = Date.now();
const future = new Date(now + 60_000).toISOString();
const past = new Date(now - 60_000).toISOString();

describe("lockState", () => {
  it("is open without a row", () => expect(lockState(null, now)).toBe("open"));
  it("is open below the limit", () =>
    expect(lockState({ failures: 3, locked_until: null }, now)).toBe("open"));
  it("is locked while a timed lock runs", () =>
    expect(lockState({ failures: 6, locked_until: future }, now)).toBe("locked"));
  it("is blocked when permanent", () =>
    expect(lockState({ failures: 6, locked_until: "infinity" }, now)).toBe("blocked"));
  it("is locked when over the limit even if the lock is past", () =>
    expect(lockState({ failures: 6, locked_until: past }, now)).toBe("locked"));
  it("is open when the counter restarted after an expired lock", () =>
    expect(lockState({ failures: 2, locked_until: past }, now)).toBe("open"));
});

describe("rawLockState", () => {
  it("is open when a finite lock has expired", () =>
    expect(rawLockState({ failures: 6, locked_until: past }, now)).toBe("open"));
  it("is locked while a timed lock runs", () =>
    expect(rawLockState({ failures: 6, locked_until: future }, now)).toBe("locked"));
  it("is blocked when permanent", () =>
    expect(rawLockState({ failures: 6, locked_until: "infinity" }, now)).toBe("blocked"));
});

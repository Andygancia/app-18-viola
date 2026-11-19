import { describe, it, expect } from "vitest";
import {
  serverStatus,
  dbStatus,
  nextSamples,
  MAX_SAMPLES,
  type LoadSample,
} from "@/lib/host/load";

const base = {
  serverMs: 100,
  dbClients: 5,
  dbMax: 60,
  dbActive: 1,
};

describe("serverStatus", () => {
  it("classifies thresholds", () => {
    expect(serverStatus(799)).toBe("Normale");
    expect(serverStatus(800)).toBe("Sotto sforzo");
    expect(serverStatus(1999)).toBe("Sotto sforzo");
    expect(serverStatus(2000)).toBe("Lento");
    expect(serverStatus(null)).toBe("Nessuna risposta");
  });
});

describe("dbStatus", () => {
  it("classifies thresholds", () => {
    expect(dbStatus(29, 60)).toBe("Normale");
    expect(dbStatus(30, 60)).toBe("Sotto sforzo");
    expect(dbStatus(47, 60)).toBe("Sotto sforzo");
    expect(dbStatus(48, 60)).toBe("Al limite");
    expect(dbStatus(null, 60)).toBe("Nessuna risposta");
    expect(dbStatus(5, null)).toBe("Nessuna risposta");
    expect(dbStatus(5, 0)).toBe("Nessuna risposta");
  });
});

describe("nextSamples", () => {
  const ok = (t: number, xact: number | null) => ({
    t,
    ok: true,
    xact,
    ...base,
  });
  const fail = (t: number) => ({
    t,
    ok: false,
    serverMs: null,
    dbClients: null,
    dbMax: null,
    dbActive: null,
    xact: null,
  });

  it("first ok sample has null qps", () => {
    const r = nextSamples([], ok(1000, 100));
    expect(r).toHaveLength(1);
    expect(r[0].qps).toBeNull();
  });

  it("computes qps from previous ok sample", () => {
    const a = nextSamples([], ok(0, 100));
    const b = nextSamples(a, ok(10_000, 150));
    expect(b[1].qps).toBe(5);
  });

  it("failed sample has null qps and later sample uses last ok", () => {
    let s: LoadSample[] = nextSamples([], ok(0, 100));
    s = nextSamples(s, fail(10_000));
    expect(s[1].qps).toBeNull();
    s = nextSamples(s, ok(20_000, 200));
    expect(s[2].qps).toBe(5);
  });

  it("decreasing xact gives null qps", () => {
    const a = nextSamples([], ok(0, 100));
    expect(nextSamples(a, ok(10_000, 50))[1].qps).toBeNull();
  });

  it("non-positive dt gives null qps", () => {
    const a = nextSamples([], ok(5000, 100));
    expect(nextSamples(a, ok(5000, 200))[1].qps).toBeNull();
  });

  it("keeps last MAX_SAMPLES", () => {
    let s: LoadSample[] = [];
    for (let i = 0; i < 61; i++) s = nextSamples(s, ok(i * 1000, i));
    expect(s).toHaveLength(MAX_SAMPLES);
    expect(s[0].t).toBe(1000);
  });
});

import { describe, expect, it } from "vitest";
import { contestOutcomeText, contestQueues } from "@/lib/malus/contests";
import type { MalusReportRow } from "@/lib/malus/manage";

const r = (id: number, over: Partial<MalusReportRow> = {}): MalusReportRow =>
  ({
    id,
    title: "x",
    points: 10,
    note: null,
    status: "active",
    created_at: "2026-11-18T20:00:00Z",
    target_id: "t",
    target_name: "Target",
    target_nickname: null,
    reporter_id: "r",
    reporter_name: "Reporter",
    reporter_nickname: null,
    contested_at: null,
    contest_note: null,
    reviewed_at: null,
    ...over,
  }) as MalusReportRow;

describe("contestQueues", () => {
  it("orders open by contested_at ascending", () => {
    const { open } = contestQueues([
      r(1, { status: "contested", contested_at: "2026-11-18T22:00:00Z" }),
      r(2, { status: "contested", contested_at: "2026-11-18T21:00:00Z" }),
    ]);
    expect(open.map((x) => x.id)).toEqual([2, 1]);
  });
  it("orders decided by reviewed_at descending", () => {
    const { decided } = contestQueues([
      r(1, { status: "annulled", contested_at: "2026-11-18T20:00:00Z", reviewed_at: "2026-11-18T21:00:00Z" }),
      r(2, { status: "confirmed", contested_at: "2026-11-18T20:00:00Z", reviewed_at: "2026-11-18T22:00:00Z" }),
    ]);
    expect(decided.map((x) => x.id)).toEqual([2, 1]);
  });
  it("ignores never-contested and active rows", () => {
    const q = contestQueues([
      r(1, { status: "annulled", contested_at: null, reviewed_at: "2026-11-18T21:00:00Z" }),
      r(2, { status: "active" }),
    ]);
    expect(q.open).toEqual([]);
    expect(q.decided).toEqual([]);
  });
  it("caps decided at 50", () => {
    const rows = Array.from({ length: 60 }, (_, i) =>
      r(i, {
        status: "confirmed",
        contested_at: "2026-11-18T20:00:00Z",
        reviewed_at: new Date(Date.UTC(2026, 10, 18, 21, i)).toISOString(),
      }),
    );
    const { decided } = contestQueues(rows);
    expect(decided).toHaveLength(50);
    expect(decided[0].id).toBe(59);
  });
});

describe("contestOutcomeText", () => {
  it("annulled with reporter penalises the reporter", () => {
    expect(contestOutcomeText(r(1, { status: "annulled", reporter_nickname: "Rep" }))).toBe(
      "Contestazione approvata · penalità −10 a Reporter (Rep)",
    );
  });
  it("annulled without reporter", () => {
    expect(contestOutcomeText(r(1, { status: "annulled", reporter_id: null, reporter_name: null }))).toBe(
      "Contestazione approvata",
    );
  });
  it("confirmed penalises the target", () => {
    expect(contestOutcomeText(r(1, { status: "confirmed", target_nickname: "Tgt" }))).toBe(
      "Contestazione respinta · penalità −10 a Target (Tgt)",
    );
  });
});

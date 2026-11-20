import { describe, expect, it } from "vitest";
import { missionCardLabel, missionReviewAction, missionStatusLabel, pointsBreakdown } from "@/lib/guests/detail";
import type { MissionStatus } from "@/lib/missions/status";

describe("missionStatusLabel", () => {
  const all: Record<MissionStatus, string> = {
    todo: "Da fare",
    pending: "In attesa",
    voting: "In attesa",
    approved: "Approvata",
    rejected: "Rifiutata",
  };
  for (const [status, label] of Object.entries(all)) {
    it(`${status} -> ${label}`, () => {
      expect(missionStatusLabel(status as MissionStatus)).toBe(label);
    });
  }
});

describe("missionCardLabel", () => {
  const now = new Date("2026-11-17T20:00:00Z");
  it("todo past its deadline is Scaduta", () => {
    expect(missionCardLabel({ status: "todo", expiresAt: "2026-11-17T19:00:00Z" }, now)).toBe("Scaduta");
  });
  it("todo before the deadline or without one is Da fare", () => {
    expect(missionCardLabel({ status: "todo", expiresAt: "2026-11-17T21:00:00Z" }, now)).toBe("Da fare");
    expect(missionCardLabel({ status: "todo", expiresAt: null }, now)).toBe("Da fare");
  });
  it("a sent mission keeps its status after the deadline", () => {
    expect(missionCardLabel({ status: "approved", expiresAt: "2026-11-17T19:00:00Z" }, now)).toBe("Approvata");
  });
});

describe("pointsBreakdown", () => {
  it("splits total into missions, bonus and malus", () => {
    expect(pointsBreakdown(25, 10, 0)).toEqual({ total: 25, missions: 15, bonus: 10, malus: 0 });
    expect(pointsBreakdown(-5, 3, 20)).toEqual({ total: -5, missions: 12, bonus: 3, malus: 20 });
  });
  it("never goes negative", () => {
    expect(pointsBreakdown(0, 5, 0).missions).toBe(0);
  });
});

describe("missionReviewAction", () => {
  it("a pending proof gets the review buttons", () => {
    expect(missionReviewAction({ kind: "individual", vote: false }, "s1")).toBe("review");
    expect(missionReviewAction({ kind: "duel", vote: false }, "s1")).toBe("review");
    expect(missionReviewAction({ kind: "group", vote: true }, "s1")).toBe("review");
  });
  it("a pending duel vote (tie) is decided only in Revisione", () => {
    expect(missionReviewAction({ kind: "duel", vote: true }, "s1")).toBe("duel_vote");
  });
  it("nothing without a pending proof", () => {
    expect(missionReviewAction({ kind: "individual", vote: false }, undefined)).toBeNull();
    expect(missionReviewAction({ kind: "duel", vote: true }, undefined)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import type { OpenVote } from "@/lib/missions/vote";
import { nextVote } from "@/lib/vv/vote-queue";

const NOW = Date.parse("2026-11-20T21:00:00Z");

function vote(pollId: number, closesInSec: number): OpenVote {
  return {
    pollId,
    isDuel: false,
    title: `Missione ${pollId}`,
    subject: "Anna",
    options: [],
    closesAt: new Date(NOW + closesInSec * 1000).toISOString(),
  };
}

describe("nextVote", () => {
  it("returns null with no votes", () => {
    expect(nextVote([], new Set(), NOW)).toBeNull();
  });
  it("picks the vote closing first", () => {
    const votes = [vote(1, 90), vote(2, 30), vote(3, 60)];
    expect(nextVote(votes, new Set(), NOW)?.pollId).toBe(2);
  });
  it("skips answered votes", () => {
    const votes = [vote(1, 90), vote(2, 30)];
    expect(nextVote(votes, new Set([2]), NOW)?.pollId).toBe(1);
    expect(nextVote(votes, new Set([1, 2]), NOW)).toBeNull();
  });
  it("skips expired votes, including one closing right now", () => {
    const votes = [vote(1, -5), vote(2, 0), vote(3, 45)];
    expect(nextVote(votes, new Set(), NOW)?.pollId).toBe(3);
    expect(nextVote([vote(1, -5), vote(2, 0)], new Set(), NOW)).toBeNull();
  });
});

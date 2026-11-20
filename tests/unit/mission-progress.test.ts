import { describe, expect, it } from "vitest";
import type { MissionCard, MissionData } from "@/lib/missions/load";
import { countMissionProgress } from "@/lib/missions/progress";

function card(status: MissionCard["status"], id: number, kind: MissionCard["kind"] = "individual"): MissionCard {
  return {
    assignmentId: id,
    title: `m${id}`,
    description: null,
    points: 10,
    requiresPhoto: false,
    requiresText: false,
    difficulty: 1,
    active: true,
    vote: false,
    kind,
    status,
    releasedAt: null,
    expiresAt: null,
    durationMinutes: null,
    myPhotoPath: null,
    pointsAwarded: 0,
    duel: null,
  };
}

describe("countMissionProgress", () => {
  it("only won duels count as completed", () => {
    const won = { ...card("approved", 1, "duel"), duel: { opponent: "Bruno", outcome: "won" as const } };
    const lost = { ...card("approved", 2, "duel"), duel: { opponent: "Anna", outcome: "lost" as const } };
    const data: MissionData = { individual: [], specific: [], group: [], duel: [won, lost], teammates: [], teamName: null };
    expect(countMissionProgress(data)).toEqual({ completed: 1, inReview: 0 });
  });

  it("is zero with no missions", () => {
    const data: MissionData = { individual: [], specific: [], group: [], duel: [], teammates: [], teamName: null };
    expect(countMissionProgress(data)).toEqual({ completed: 0, inReview: 0 });
  });

  it("counts approved as completed and pending as in review across all sections", () => {
    const data: MissionData = {
      individual: [card("approved", 1), card("pending", 2), card("todo", 3)],
      specific: [card("approved", 4, "specific"), card("rejected", 5, "specific")],
      group: [card("approved", 6, "group"), card("pending", 7, "group")],
      duel: [],
      teammates: ["anna"],
      teamName: "Squadra 1",
    };
    expect(countMissionProgress(data)).toEqual({ completed: 3, inReview: 2 });
  });
});

describe("voting missions", () => {
  it("counts voting as in review", () => {
    const data: MissionData = { individual: [card("voting", 1)], specific: [], group: [], duel: [], teammates: [], teamName: null };
    expect(countMissionProgress(data)).toEqual({ completed: 0, inReview: 1 });
  });
});

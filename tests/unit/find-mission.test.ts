import { describe, expect, it } from "vitest";
import { findMission, type MissionCard, type MissionData } from "@/lib/missions/load";

const card = (assignmentId: number, kind: MissionCard["kind"]): MissionCard => ({
  assignmentId,
  title: `m${assignmentId}`,
  description: null,
  points: 10,
  requiresPhoto: false,
  requiresText: false,
  difficulty: 1,
  active: true,
    vote: false,
  kind,
  status: "todo",
  releasedAt: null,
  expiresAt: null,
  durationMinutes: null,
  myPhotoPath: null,
  pointsAwarded: 0,
    duel: null,
});

const data: MissionData = {
  individual: [card(1, "individual")],
  specific: [card(2, "specific")],
  group: [card(3, "group")],
  duel: [],
  teammates: ["Ada"],
  teamName: "Beta",
};

describe("findMission", () => {
  it("finds a mission of any kind with the team", () => {
    expect(findMission(data, 3)).toEqual({ card: data.group[0], teamName: "Beta", teammates: ["Ada"] });
    expect(findMission(data, 2)?.card.kind).toBe("specific");
  });

  it("returns null for a mission that is not the guest's", () => {
    expect(findMission(data, 99)).toBeNull();
  });
});

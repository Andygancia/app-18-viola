import { describe, expect, it } from "vitest";
import type { MissionCard, MissionData } from "@/lib/missions/load";
import {
  activeMissions,
  flattenMissions,
  formatClock,
  kindLabel,
  missionCounters,
  moreActive,
  moreArriving,
  timerStage,
} from "@/lib/missions/active";

const now = Date.parse("2026-12-01T20:00:00Z");

function card(id: number, over: Partial<MissionCard> = {}): MissionCard {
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
    kind: "individual",
    status: "todo",
    releasedAt: null,
    expiresAt: null,
    durationMinutes: null,
    myPhotoPath: null,
    pointsAwarded: 0,
    duel: null,
    ...over,
  };
}

describe("duels", () => {
  const duelCard = (id: number, outcome: "won" | "lost" | "open") =>
    card(id, { kind: "duel", duel: { opponent: "Bruno", outcome } });

  it("a lost duel is not active", () => {
    const cards = [duelCard(1, "open"), duelCard(2, "lost")];
    expect(activeMissions(cards, now).map((m) => m.assignmentId)).toEqual([1]);
  });

  it("kindLabel names duels DUELLO", () => {
    expect(kindLabel("duel")).toBe("DUELLO");
  });

  it("flattenMissions includes duels", () => {
    const data: MissionData = { individual: [], specific: [], group: [], duel: [duelCard(9, "open")], teammates: [], teamName: null };
    expect(flattenMissions(data).map((m) => m.assignmentId)).toEqual([9]);
  });
});

describe("flattenMissions", () => {
  it("joins the three sections", () => {
    const data: MissionData = {
      individual: [card(1)],
      specific: [card(2, { kind: "specific" })],
      group: [card(3, { kind: "group" })],
      duel: [],
      teammates: [],
      teamName: null,
    };
    expect(flattenMissions(data).map((m) => m.assignmentId)).toEqual([1, 2, 3]);
  });
});

describe("activeMissions", () => {
  it("excludes pending, approved, inactive and expired missions", () => {
    const list = [
      card(1, { status: "pending" }),
      card(2, { status: "approved" }),
      card(3, { active: false }),
      card(4, { expiresAt: "2026-12-01T19:59:59Z" }),
      card(5, { expiresAt: "2026-12-01T20:00:00Z" }),
      card(6),
      card(7, { status: "rejected" }),
    ];
    expect(activeMissions(list, now).map((m) => m.assignmentId)).toEqual([6, 7]);
  });

  it("puts timed missions first (soonest first), then untimed by newest release", () => {
    const list = [
      card(1, { releasedAt: "2026-12-01T19:00:00Z" }),
      card(2, { expiresAt: "2026-12-01T20:30:00Z" }),
      card(3, { releasedAt: "2026-12-01T19:30:00Z" }),
      card(4, { expiresAt: "2026-12-01T20:05:00Z", status: "rejected" }),
      card(5),
    ];
    expect(activeMissions(list, now).map((m) => m.assignmentId)).toEqual([4, 2, 3, 1, 5]);
  });
});

describe("missionCounters", () => {
  it("counts approved as fatte, pending as in revisione, open active as in corso", () => {
    const list = [
      card(1, { status: "approved" }),
      card(2, { status: "approved", kind: "group" }),
      card(3, { status: "pending" }),
      card(4),
      card(5, { status: "rejected" }),
      card(6, { expiresAt: "2026-12-01T19:00:00Z" }),
      card(7, { active: false }),
    ];
    expect(missionCounters(list, now)).toEqual({ inCorso: 2, fatte: 2, inRevisione: 1 });
  });

  it("counts a duel as fatte only when won", () => {
    const list = [
      card(1, { status: "approved", kind: "duel", duel: { opponent: "B", outcome: "won" } }),
      card(2, { status: "approved", kind: "duel", duel: { opponent: "C", outcome: "lost" } }),
    ];
    expect(missionCounters(list, now).fatte).toBe(1);
  });

  it("is all zero without missions", () => {
    expect(missionCounters([], now)).toEqual({ inCorso: 0, fatte: 0, inRevisione: 0 });
  });
});

describe("timerStage", () => {
  it("follows the stage boundaries", () => {
    expect(timerStage(61_000)).toBe("normal");
    expect(timerStage(60_000)).toBe("warn");
    expect(timerStage(30_001)).toBe("warn");
    expect(timerStage(30_000)).toBe("danger");
    expect(timerStage(10_001)).toBe("danger");
    expect(timerStage(10_000)).toBe("final");
    expect(timerStage(1)).toBe("final");
    expect(timerStage(0)).toBe("expired");
    expect(timerStage(-5)).toBe("expired");
  });
});

describe("kindLabel", () => {
  it("names each kind, using the team name for group missions", () => {
    expect(kindLabel("individual")).toBe("MISSIONE PERSONALE");
    expect(kindLabel("specific", "Squadra 2")).toBe("MISSIONE SEGRETA");
    expect(kindLabel("group", "Squadra 2")).toBe("Squadra 2");
    expect(kindLabel("group", null)).toBe("SQUADRA");
    expect(kindLabel("group", "   ")).toBe("SQUADRA");
    expect(kindLabel("group")).toBe("SQUADRA");
  });
});

describe("formatClock", () => {
  it("shows mm:ss, rounding up, and h:mm:ss past an hour", () => {
    expect(formatClock(252_000)).toBe("04:12");
    expect(formatClock(8_200)).toBe("00:09");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(3_725_000)).toBe("1:02:05");
  });
});

describe("more labels", () => {
  it("uses the singular for one", () => {
    expect(moreActive(1)).toBe("+1 altra attiva");
    expect(moreArriving(1)).toBe("+1 altra missione in arrivo");
  });

  it("uses the plural from two", () => {
    expect(moreActive(2)).toBe("+2 altre attive");
    expect(moreArriving(4)).toBe("+4 altre missioni in arrivo");
  });
});

describe("vote missions", () => {
  it("a rejected vote mission is not active, a rejected normal one is", () => {
    const cards = [card(1, { status: "rejected", vote: true }), card(2, { status: "rejected" })];
    expect(activeMissions(cards, now).map((m) => m.assignmentId)).toEqual([2]);
  });
  it("a voting mission is not active and counts in revisione even past its deadline", () => {
    const voting = card(3, { status: "voting", vote: true, expiresAt: "2026-12-01T19:00:00Z" });
    expect(activeMissions([voting], now)).toEqual([]);
    expect(missionCounters([voting], now)).toEqual({ inCorso: 0, fatte: 0, inRevisione: 1 });
  });
});

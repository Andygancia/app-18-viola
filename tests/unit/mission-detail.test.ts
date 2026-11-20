import { describe, expect, it } from "vitest";
import { archiveLabel, formatReleaseTime, missionOutcome, missionView, OUTCOME_TEXT, pendingLabel } from "@/lib/missions/detail";
import type { MissionCard } from "@/lib/missions/load";

const now = Date.parse("2026-12-01T20:00:00Z");
const past = "2026-12-01T19:00:00Z";
const future = "2026-12-01T21:00:00Z";

function card(over: Partial<MissionCard> = {}): MissionCard {
  return {
    assignmentId: 7,
    title: "m",
    description: null,
    points: 10,
    requiresPhoto: true,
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

describe("vote missions", () => {
  it("voting is shown as pending", () => {
    expect(missionView(card({ status: "voting", vote: true }), now, false)).toBe("pending");
  });
  it("a rejected vote mission is archived as non superata", () => {
    const m = card({ status: "rejected", vote: true });
    expect(missionView(m, now, false)).toBe("archive");
    expect(missionOutcome(m, now)).toBe("non-superata");
    expect(OUTCOME_TEXT["non-superata"]).toBe("Non superata");
  });
  it("a rejected normal mission is unchanged", () => {
    const m = card({ status: "rejected" });
    expect(missionOutcome(m, now)).toBe("rifiutata");
    expect(missionView(m, now, false)).toBe("active");
  });
});

describe("duel outcomes", () => {
  it("duel outcomes label the archive", () => {
    const won = card({ kind: "duel", status: "approved", duel: { opponent: "B", outcome: "won" } });
    const lost = card({ kind: "duel", status: "approved", duel: { opponent: "B", outcome: "lost" } });
    expect(missionOutcome(won, now)).toBe("duello-vinto");
    expect(missionOutcome(lost, now)).toBe("duello-perso");
    expect(OUTCOME_TEXT["duello-vinto"]).toBe("Duello vinto");
    expect(archiveLabel(won, now)).toBe("DUELLO VINTO");
    expect(archiveLabel(lost, now)).toBe("DUELLO PERSO");
  });
});

describe("missionView", () => {
  it("is active for a todo or rejected mission still open", () => {
    expect(missionView(card(), now, false)).toBe("active");
    expect(missionView(card({ status: "rejected", expiresAt: future }), now, false)).toBe("active");
  });

  it("is pending while in review, also past the expiry", () => {
    expect(missionView(card({ status: "pending", expiresAt: past }), now, false)).toBe("pending");
  });

  it("is archive when approved, expired, switched off or the evening is closed", () => {
    expect(missionView(card({ status: "approved" }), now, false)).toBe("archive");
    expect(missionView(card({ expiresAt: past }), now, false)).toBe("archive");
    expect(missionView(card({ active: false }), now, false)).toBe("archive");
    expect(missionView(card(), now, true)).toBe("archive");
  });
});

describe("missionOutcome", () => {
  it("maps the archived states", () => {
    expect(missionOutcome(card({ status: "approved", active: false }), now)).toBe("completata");
    expect(missionOutcome(card({ active: false }), now)).toBe("non-disponibile");
    expect(missionOutcome(card({ status: "rejected", expiresAt: past }), now)).toBe("rifiutata");
    expect(missionOutcome(card({ expiresAt: past }), now)).toBe("scaduta");
    // Still open but the evening closed: no longer available.
    expect(missionOutcome(card(), now)).toBe("non-disponibile");
  });
});

describe("archiveLabel (list) matches the detail outcome", () => {
  const cases: [string, Partial<MissionCard>, string][] = [
    ["approved", { status: "approved" }, "COMPLETATA"],
    ["rejected + expired", { status: "rejected", expiresAt: past }, "RIFIUTATA"],
    ["rejected + inactive", { status: "rejected", active: false }, "RIFIUTATA"],
    ["todo expired", { expiresAt: past }, "SCADUTA"],
    ["todo inactive", { active: false }, "NON PIÙ DISPONIBILE"],
    ["todo when closed", {}, "NON PIÙ DISPONIBILE"],
  ];
  it.each(cases)("%s", (_name, over, label) => {
    const m = card(over);
    expect(archiveLabel(m, now)).toBe(label);
    expect(archiveLabel(m, now)).toBe(OUTCOME_TEXT[missionOutcome(m, now)].toUpperCase());
  });
  it("keeps the detail wording", () => {
    expect(OUTCOME_TEXT).toEqual({
      completata: "Completata",
      scaduta: "Scaduta",
      rifiutata: "Rifiutata",
      "non-disponibile": "Non più disponibile",
      "duello-vinto": "Duello vinto",
      "duello-perso": "Duello perso",
      "non-superata": "Non superata",
    });
  });
});

describe("formatReleaseTime", () => {
  it("shows HH:MM in Italian time, or a dash", () => {
    expect(formatReleaseTime("2026-12-01T20:40:00Z")).toBe("21:40");
    expect(formatReleaseTime(null)).toBe("—");
  });
});

describe("pendingLabel", () => {
  it("names each waiting state", () => {
    expect(pendingLabel(card({ status: "voting", vote: true }))).toBe("VOTAZIONE IN CORSO");
    expect(pendingLabel(card({ status: "pending", vote: true }))).toBe("PAREGGIO · DECIDE L'HOST");
    expect(pendingLabel(card({ status: "pending" }))).toBe("PROVA IN REVISIONE");
    expect(pendingLabel(card({ status: "pending", kind: "group" }))).toBe("PROVA DELLA SQUADRA IN REVISIONE");
  });
});

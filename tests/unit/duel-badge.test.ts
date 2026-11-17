import { describe, expect, it } from "vitest";
import { duelBadge } from "../../src/lib/missions/duel";

describe("duelBadge", () => {
  it("duelBadge names each outcome", () => {
    expect(duelBadge("won")).toBe("Duello · vinto");
    expect(duelBadge("lost")).toBe("Duello · perso");
    expect(duelBadge("open")).toBe("Duello · aperto");
  });
});

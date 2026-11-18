import { describe, expect, it } from "vitest";
import { newMissionTitle } from "@/lib/missions/new-title";

describe("newMissionTitle", () => {
  it("maps each kind to its popup title", () => {
    expect(newMissionTitle("individual")).toBe("Nuova missione individuale");
    expect(newMissionTitle("specific")).toBe("Nuova missione specifica");
    expect(newMissionTitle("group")).toBe("Nuova missione di gruppo");
    expect(newMissionTitle("duel")).toBe("Nuovo duello");
  });
});

import { describe, expect, it } from "vitest";
import { audienceLabel } from "@/lib/missions/audience";

describe("audienceLabel", () => {
  it("returns null for all", () => {
    expect(audienceLabel("all", ["x"])).toBeNull();
  });
  it("lists names for only", () => {
    expect(audienceLabel("only", ["Marco", "Giulia"])).toBe("Solo: Marco, Giulia");
  });
  it("warns when only is empty", () => {
    expect(audienceLabel("only", [])).toBe("Nessuno selezionato: questa missione non arriverà a nessuno");
  });
  it("counts excluded", () => {
    expect(audienceLabel("except", ["a", "b"])).toBe("Esclusi: 2");
  });
});

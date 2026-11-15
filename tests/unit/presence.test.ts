import { describe, expect, it } from "vitest";
import { splitPresence } from "@/lib/access/presence";

const at = "2026-11-14T20:00:00Z";

describe("splitPresence", () => {
  it("splits present and missing guests", () => {
    const r = splitPresence([
      { display_name: "Anna", nickname: null, checked_in_at: at },
      { display_name: "Bruno", nickname: null, checked_in_at: null },
    ]);
    expect(r).toEqual({ present: ["Anna"], missing: ["Bruno"] });
  });

  it("labels with the nickname", () => {
    const r = splitPresence([{ display_name: "Anna Rossi", nickname: "Nanni", checked_in_at: null }]);
    expect(r.missing).toEqual(["Anna Rossi (Nanni)"]);
  });

  it("sorts in Italian order, ignoring case and accents", () => {
    const r = splitPresence([
      { display_name: "zoe", nickname: null, checked_in_at: null },
      { display_name: "Èlia", nickname: null, checked_in_at: null },
      { display_name: "Carlo", nickname: null, checked_in_at: null },
      { display_name: "anna", nickname: null, checked_in_at: null },
    ]);
    expect(r.missing).toEqual(["anna", "Carlo", "Èlia", "zoe"]);
  });

  it("returns empty lists for no rows", () => {
    expect(splitPresence([])).toEqual({ present: [], missing: [] });
  });
});

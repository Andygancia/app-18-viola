import { describe, expect, it } from "vitest";
import { NAV_GROUPS, isActive } from "@/components/host/shell/nav-items";

describe("isActive", () => {
  it("matches the dashboard only on the exact path", () => {
    expect(isActive("/host", "/host")).toBe(true);
    expect(isActive("/host", "/host/guests")).toBe(false);
  });
  it("matches sub-pages of a section but not paths that share a prefix", () => {
    expect(isActive("/host/guests", "/host/guests")).toBe(true);
    expect(isActive("/host/guests", "/host/guests/abc")).toBe(true);
    expect(isActive("/host/plan", "/host/planx")).toBe(false);
  });
});

describe("NAV_GROUPS", () => {
  it("lists the four groups in order", () => {
    expect(NAV_GROUPS.map((g) => g.title)).toEqual(["Serata", "Preparazione", "Contenuti", "Archivio"]);
  });
  it("orders the items inside each group", () => {
    expect(NAV_GROUPS.map((g) => g.items.map((i) => i.label))).toEqual([
      ["Dashboard", "Fasi", "Revisione", "Assegna punti", "Classifica"],
      ["Invitati", "Missioni", "Piano", "Info", "QR"],
      ["Foto", "Canzoni"],
      ["Serate", "Impostazioni"],
    ]);
  });
  it("covers exactly the 14 previous host links", () => {
    const hrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect([...hrefs].sort()).toEqual(
      [
        "/host",
        "/host/phases",
        "/host/guests",
        "/host/missions",
        "/host/plan",
        "/host/leaderboard",
        "/host/punti",
        "/host/evenings",
        "/host/review",
        "/host/photos",
        "/host/songs",
        "/host/info",
        "/host/qr",
        "/host/settings",
      ].sort(),
    );
  });
});

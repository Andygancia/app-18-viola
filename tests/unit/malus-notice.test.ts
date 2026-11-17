import { describe, expect, it } from "vitest";
import { formatMalusPoints, malusStatusLabel, parseMalusNotice } from "@/lib/malus/notice";

describe("parseMalusNotice", () => {
  it("parses points and title", () => {
    expect(parseMalusNotice("-10 punti · Telefono a tavola")).toEqual({ points: 10, title: "Telefono a tavola" });
  });
  it("keeps separators inside the title", () => {
    expect(parseMalusNotice("-5 punti · A · B")).toEqual({ points: 5, title: "A · B" });
  });
  it("rejects bonus and malformed bodies", () => {
    expect(parseMalusNotice("+10 punti · x")).toBeNull();
    expect(parseMalusNotice("-10 punti")).toBeNull();
  });
});

describe("labels", () => {
  it("labels statuses", () => {
    expect(malusStatusLabel("active")).toBe("Valido");
    expect(malusStatusLabel("contested")).toBe("Contestato");
    expect(malusStatusLabel("confirmed")).toBe("Confermato");
    expect(malusStatusLabel("annulled")).toBe("Annullato");
  });
  it("formats points with a true minus", () => {
    expect(formatMalusPoints(10)).toBe("−10");
  });
});

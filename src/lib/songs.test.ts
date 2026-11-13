import { describe, expect, it } from "vitest";
import { validateSong } from "./songs";

describe("validateSong", () => {
  it("trims and accepts", () => {
    expect(validateSong({ title: " A ", artist: "B" })).toEqual({ title: "A", artist: "B", link: null });
  });
  it("rejects empty or too long", () => {
    expect(validateSong({ title: "  ", artist: "B" })).toBeNull();
    expect(validateSong({ title: "A", artist: "x".repeat(121) })).toBeNull();
  });
  it("link must be https", () => {
    expect(validateSong({ title: "A", artist: "B", link: "http://x.it" })).toBeNull();
    expect(validateSong({ title: "A", artist: "B", link: "https://x.it" })?.link).toBe("https://x.it");
  });
});

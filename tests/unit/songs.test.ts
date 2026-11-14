import { describe, expect, it } from "vitest";
import { validateSong } from "@/lib/songs";

describe("validateSong", () => {
  it("trims and accepts", () => {
    expect(validateSong({ title: " A ", artist: " B " })).toEqual({ title: "A", artist: "B" });
  });
  it("artist is optional", () => {
    expect(validateSong({ title: "A" })).toEqual({ title: "A", artist: null });
    expect(validateSong({ title: "A", artist: "   " })).toEqual({ title: "A", artist: null });
  });
  it("rejects empty title or too long fields", () => {
    expect(validateSong({ title: "  ", artist: "B" })).toBeNull();
    expect(validateSong({ title: "x".repeat(121) })).toBeNull();
    expect(validateSong({ title: "A", artist: "x".repeat(121) })).toBeNull();
  });
});

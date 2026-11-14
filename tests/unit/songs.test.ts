import { describe, expect, it } from "vitest";
import { groupSongsByGuest, validateSong } from "@/lib/songs";

describe("groupSongsByGuest", () => {
  const guests = [
    { id: "b", display_name: "Bea" },
    { id: "a", display_name: "Ale" },
    { id: "c", display_name: "Carlo" },
  ];
  const songs = [
    { id: 1, user_id: "b", title: "x" },
    { id: 2, user_id: "a", title: "y" },
    { id: 3, user_id: "b", title: "z" },
  ];
  it("groups by guest sorted by name, keeping song order and guests without songs", () => {
    const g = groupSongsByGuest(guests, songs, { includeEmpty: true });
    expect(g.map((x) => x.guest.display_name)).toEqual(["Ale", "Bea", "Carlo"]);
    expect(g[1].songs.map((s) => s.id)).toEqual([1, 3]);
    expect(g[2].songs).toEqual([]);
  });
  it("can drop guests without songs", () => {
    const g = groupSongsByGuest(guests, songs, { includeEmpty: false });
    expect(g.map((x) => x.guest.id)).toEqual(["a", "b"]);
  });
  it("ignores songs of unknown guests", () => {
    expect(groupSongsByGuest(guests, [{ id: 9, user_id: "zz", title: "q" }], { includeEmpty: false })).toEqual([]);
  });
});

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

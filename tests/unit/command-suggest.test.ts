import { describe, expect, it } from "vitest";
import { filterCommands, findCommandQuery, insertCommand, splitHighlights } from "@/lib/missions/command-suggest";

describe("findCommandQuery", () => {
  it("finds a / after whitespace up to the caret", () => {
    expect(findCommandQuery("ciao /pe", 8)).toEqual({ start: 5, query: "pe" });
  });
  it("finds a / at the start of the text", () => {
    expect(findCommandQuery("/", 1)).toEqual({ start: 0, query: "" });
    expect(findCommandQuery("/squ", 4)).toEqual({ start: 0, query: "squ" });
  });
  it("finds a / after a newline", () => {
    expect(findCommandQuery("ciao\n/p", 7)).toEqual({ start: 5, query: "p" });
  });
  it("ignores a / glued to a word", () => {
    expect(findCommandQuery("a/b", 3)).toBeNull();
  });
  it("returns null when there is no / before the caret", () => {
    expect(findCommandQuery("ciao", 4)).toBeNull();
    expect(findCommandQuery("", 0)).toBeNull();
  });
  it("returns null when a space separates the / from the caret", () => {
    expect(findCommandQuery("/pe x", 5)).toBeNull();
  });
  it("only looks up to the caret", () => {
    expect(findCommandQuery("ciao /persona", 8)).toEqual({ start: 5, query: "pe" });
  });
  it("accepts uppercase letters (iOS auto-capitalisation)", () => {
    expect(findCommandQuery("/P", 2)).toEqual({ start: 0, query: "P" });
    expect(filterCommands("P").map((c) => c.token)).toEqual(["/persona-random"]);
  });
  it("returns null for characters outside [a-z-]", () => {
    expect(findCommandQuery("/pe1", 4)).toBeNull();
  });
});

describe("filterCommands", () => {
  it("returns all commands for an empty query", () => {
    expect(filterCommands("").map((c) => c.token)).toEqual(["/persona-random", "/squadra-random", "/votazione"]);
  });
  it("prefix-matches the token without /", () => {
    expect(filterCommands("sq").map((c) => c.token)).toEqual(["/squadra-random"]);
    expect(filterCommands("pe").map((c) => c.token)).toEqual(["/persona-random"]);
  });
  it("is case-insensitive", () => {
    expect(filterCommands("SQ").map((c) => c.token)).toEqual(["/squadra-random"]);
  });
  it("returns nothing when no command matches", () => {
    expect(filterCommands("random")).toEqual([]);
  });
});

describe("insertCommand", () => {
  it("replaces /query with the token plus one space", () => {
    expect(insertCommand("ciao /pe", 5, 8, "/persona-random")).toEqual({ text: "ciao /persona-random ", caret: 21 });
  });
  it("keeps the text after the caret", () => {
    expect(insertCommand("/sq tutti", 0, 3, "/squadra-random")).toEqual({
      text: "/squadra-random  tutti",
      caret: 16,
    });
  });
});

describe("splitHighlights", () => {
  it("returns one plain part for text without commands", () => {
    expect(splitHighlights("ciao")).toEqual([{ text: "ciao", command: false }]);
  });
  it("returns no parts for empty text", () => {
    expect(splitHighlights("")).toEqual([]);
  });
  it("marks both tokens case-insensitively", () => {
    expect(splitHighlights("Sfida /SQUADRA-random con /persona-random!")).toEqual([
      { text: "Sfida ", command: false },
      { text: "/SQUADRA-random", command: true },
      { text: " con ", command: false },
      { text: "/persona-random", command: true },
      { text: "!", command: false },
    ]);
  });
  it("marks a token at the start and the end", () => {
    expect(splitHighlights("/persona-random")).toEqual([{ text: "/persona-random", command: true }]);
  });
});

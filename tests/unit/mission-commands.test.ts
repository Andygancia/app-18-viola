import { describe, expect, it } from "vitest";
import { hasVoteCommand, MISSION_COMMANDS, resolveMissionCommands, teamLabel } from "@/lib/missions/commands";

const none = { person: null, team: null };

describe("mission commands", () => {
  it("registers both tokens", () => {
    expect(MISSION_COMMANDS.map((c) => c.token)).toEqual(["/persona-random", "/squadra-random", "/votazione"]);
    expect(MISSION_COMMANDS.map((c) => c.label)).toEqual(["Persona a caso", "Squadra a caso", "Votazione"]);
    expect(MISSION_COMMANDS[0].description).toBe("Al suo posto chi riceve la missione vede un invitato estratto a caso.");
    expect(MISSION_COMMANDS[1].description).toBe("Al suo posto chi riceve la missione vede una squadra estratta a caso.");
  });
  it("describes the vote command", () => {
    expect(MISSION_COMMANDS[2].description).toBe("Decidono gli altri invitati votando dalla loro app.");
  });
  it("removes the vote token and collapses spaces", () => {
    expect(resolveMissionCommands("Sfida /votazione a braccio", none)).toBe("Sfida a braccio");
    expect(resolveMissionCommands("Sfida a braccio /VOTAZIONE", none)).toBe("Sfida a braccio");
  });
  it("detects the vote token", () => {
    expect(hasVoteCommand("x /VOTAZIONE")).toBe(true);
    expect(hasVoteCommand("x")).toBe(false);
    expect(hasVoteCommand(null)).toBe(false);
  });
  it("replaces the person token", () => {
    expect(resolveMissionCommands("Selfie con /persona-random", { ...none, person: "Marta" })).toBe("Selfie con Marta");
  });
  it("replaces the team token", () => {
    expect(resolveMissionCommands("Sfida /squadra-random", { ...none, team: "Alfa" })).toBe("Sfida Alfa");
  });
  it("is case-insensitive", () => {
    expect(resolveMissionCommands("/Persona-Random e /SQUADRA-random", { person: "Marta", team: "Alfa" })).toBe("Marta e Alfa");
  });
  it("gives every occurrence the same value", () => {
    expect(resolveMissionCommands("/persona-random e /PERSONA-random", { ...none, person: "Marta" })).toBe("Marta e Marta");
    expect(resolveMissionCommands("/squadra-random /squadra-random", { ...none, team: "Alfa" })).toBe("Alfa Alfa");
  });
  it("falls back when nothing was drawn", () => {
    expect(resolveMissionCommands("x /persona-random", none)).toBe("x una persona a caso");
    expect(resolveMissionCommands("x /squadra-random", none)).toBe("x una squadra a caso");
  });
  it("treats replacement text literally ($& and $1)", () => {
    expect(resolveMissionCommands("x /persona-random", { ...none, person: "$& $1" })).toBe("x $& $1");
    expect(resolveMissionCommands("x /squadra-random", { ...none, team: "$& $1" })).toBe("x $& $1");
  });
  it("leaves text without tokens alone and passes null through", () => {
    expect(resolveMissionCommands("Ciao", { person: "Marta", team: "Alfa" })).toBe("Ciao");
    expect(resolveMissionCommands(null, { person: "Marta", team: "Alfa" })).toBeNull();
  });
  it("teamLabel uses the name or falls back to Squadra <id>", () => {
    expect(teamLabel({ id: 3, name: "Alfa" })).toBe("Alfa");
    expect(teamLabel({ id: 3, name: null })).toBe("Squadra 3");
    expect(teamLabel({ id: 3, name: "  " })).toBe("Squadra 3");
  });
});

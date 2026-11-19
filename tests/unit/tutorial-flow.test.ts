import { describe, expect, it } from "vitest";
import { flowReducer, initialFlow, forwardBlocked, writesAllowed, needsCompletion } from "@/lib/tutorial/flow";
import { stepsFor } from "@/lib/tutorial/steps";

const guest = stepsFor("guest");
const notifiche = guest.indexOf("notifiche");

describe("initialFlow", () => {
  it("first run waits for the saved step before showing anything", () => {
    expect(initialFlow(14, "first")).toEqual({ count: 14, index: 0, ready: false, completion: "idle" });
  });
  it("replay starts at once from the first step", () => {
    expect(initialFlow(14, "replay").ready).toBe(true);
  });
});

describe("flowReducer", () => {
  const start = { count: 14, index: 0, ready: true, completion: "idle" as const };

  it("resume jumps to the index, clamped, and marks ready", () => {
    expect(flowReducer(initialFlow(14, "first"), { type: "resume", index: 5 })).toMatchObject({
      index: 5,
      ready: true,
    });
    expect(flowReducer(initialFlow(14, "first"), { type: "resume", index: 99 }).index).toBe(13);
  });

  it("next and back stay inside the steps", () => {
    expect(flowReducer(start, { type: "back" }).index).toBe(0);
    expect(flowReducer(start, { type: "next" }).index).toBe(1);
    expect(flowReducer({ ...start, index: 13 }, { type: "next" }).index).toBe(13);
  });

  it("records the completion status", () => {
    expect(flowReducer(start, { type: "completion", status: "error" }).completion).toBe("error");
  });
});

describe("forwardBlocked", () => {
  it("blocks the done step on first run until completion is ok", () => {
    expect(forwardBlocked("guest", "first", "notifiche", "idle")).toBe(true);
    expect(forwardBlocked("guest", "first", "notifiche", "pending")).toBe(true);
    expect(forwardBlocked("guest", "first", "notifiche", "error")).toBe(true);
    expect(forwardBlocked("guest", "first", "notifiche", "ok")).toBe(false);
    expect(forwardBlocked("access", "first", "fine", "error")).toBe(true);
  });
  it("never blocks other steps or replay", () => {
    expect(forwardBlocked("guest", "first", "malus", "idle")).toBe(false);
    expect(forwardBlocked("guest", "replay", "notifiche", "idle")).toBe(false);
  });
});

describe("needsCompletion", () => {
  it("asks for completion on arrival at the done step, once", () => {
    expect(needsCompletion("guest", "first", guest[notifiche], "idle")).toBe(true);
    expect(needsCompletion("guest", "first", guest[notifiche], "pending")).toBe(false);
    expect(needsCompletion("guest", "first", guest[notifiche], "ok")).toBe(false);
    // A failure waits for "Riprova", it is not retried by itself.
    expect(needsCompletion("guest", "first", guest[notifiche], "error")).toBe(false);
    expect(needsCompletion("guest", "replay", guest[notifiche], "idle")).toBe(false);
    expect(needsCompletion("guest", "first", "regole", "idle")).toBe(false);
  });
});

describe("writesAllowed", () => {
  it("writes only on first run, until the tutorial is marked done", () => {
    expect(writesAllowed("first", "idle")).toBe(true);
    expect(writesAllowed("first", "error")).toBe(true);
    // Going back after "notifiche": a save would revalidate and the gate would drop the flow.
    expect(writesAllowed("first", "ok")).toBe(false);
    expect(writesAllowed("replay", "idle")).toBe(false);
  });
});

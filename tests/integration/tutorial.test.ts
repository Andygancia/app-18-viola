import { beforeEach, describe, expect, it } from "vitest";
import { completeTutorialCore } from "../../src/lib/tutorial/complete";
import { loadTutorialData } from "../../src/lib/tutorial/load";
import { DEFAULT_WELCOME } from "../../src/lib/tutorial/steps";
import { admin, createGuest, resetDb } from "./helpers";

async function doneAt(id: string) {
  const { data, error } = await admin.from("profiles").select("tutorial_done_at").eq("id", id).single();
  if (error) throw error;
  return data.tutorial_done_at as string | null;
}

describe("tutorial", () => {
  beforeEach(resetDb);

  it("completeTutorialCore sets tutorial_done_at", async () => {
    const g = await createGuest("Anna");
    expect(await doneAt(g.id)).toBeNull();
    expect((await completeTutorialCore(g.client, g.id)).ok).toBe(true);
    expect(await doneAt(g.id)).not.toBeNull();
  });

  it("completeTutorialCore keeps the first timestamp", async () => {
    const g = await createGuest("Anna");
    await completeTutorialCore(g.client, g.id);
    const first = await doneAt(g.id);
    await completeTutorialCore(g.client, g.id);
    expect(await doneAt(g.id)).toBe(first);
  });

  it("loadTutorialData uses default welcome when blank", async () => {
    const g = await createGuest("Anna");
    const data = await loadTutorialData(g.client);
    expect(data.welcome.title).toBe(DEFAULT_WELCOME.title);
    expect(data.welcome.body).toBe(DEFAULT_WELCOME.body);
  });

  it("loadTutorialData uses host welcome text", async () => {
    const g = await createGuest("Anna");
    await admin.from("event_settings").update({ welcome_text: "Ciao!" }).eq("id", 1);
    const data = await loadTutorialData(g.client);
    expect(data.welcome.body).toBe("Ciao!");
    expect(data.welcome.title).toBe(DEFAULT_WELCOME.title);
  });
});

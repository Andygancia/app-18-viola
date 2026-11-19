import { beforeEach, describe, expect, it } from "vitest";
import { resetEveningCore } from "../../src/lib/evenings/reset";
import { admin, createGuest, resetDb } from "./helpers";

async function readDone(id: string) {
  const { data, error } = await admin.from("profiles").select("tutorial_done_at").eq("id", id).single();
  if (error) throw error;
  return data.tutorial_done_at as string | null;
}

async function readWelcome() {
  const { data, error } = await admin.from("event_settings").select("welcome_text").eq("id", 1).single();
  if (error) throw error;
  return data.welcome_text as string;
}

describe("profiles.tutorial_done_at", () => {
  beforeEach(resetDb);

  it("guest reads own tutorial_done_at, null by default", async () => {
    const g = await createGuest("Anna");
    const { data, error } = await g.client.from("profiles").select("tutorial_done_at").eq("id", g.id).single();
    expect(error).toBeNull();
    expect(data?.tutorial_done_at).toBeNull();
  });

  it("guest sets own tutorial_done_at", async () => {
    const g = await createGuest("Anna");
    const { error } = await g.client
      .from("profiles")
      .update({ tutorial_done_at: new Date().toISOString() })
      .eq("id", g.id);
    expect(error).toBeNull();
    expect(await readDone(g.id)).not.toBeNull();
  });

  it("guest cannot set another guest's tutorial_done_at", async () => {
    const anna = await createGuest("Anna");
    const luca = await createGuest("Luca");
    await anna.client
      .from("profiles")
      .update({ tutorial_done_at: new Date().toISOString() })
      .eq("id", luca.id);
    expect(await readDone(luca.id)).toBeNull();
  });

  it("access user sets own tutorial_done_at", async () => {
    const p = await createGuest("Porta", { role: "access" });
    const { error } = await p.client
      .from("profiles")
      .update({ tutorial_done_at: new Date().toISOString() })
      .eq("id", p.id);
    expect(error).toBeNull();
    expect(await readDone(p.id)).not.toBeNull();
  });
});

describe("event_settings.welcome_text", () => {
  beforeEach(resetDb);

  it("guest reads welcome_text, default ''", async () => {
    const g = await createGuest("Anna");
    const { data, error } = await g.client.from("event_settings").select("welcome_text").eq("id", 1).single();
    expect(error).toBeNull();
    expect(data?.welcome_text).toBe("");
  });

  it("guest cannot update welcome_text", async () => {
    const g = await createGuest("Anna");
    await g.client.from("event_settings").update({ welcome_text: "hack" }).eq("id", 1);
    expect(await readWelcome()).toBe("");
  });

  it("reset_evening keeps welcome_text", async () => {
    await admin.from("event_settings").update({ welcome_text: "x" }).eq("id", 1);
    await resetEveningCore(admin);
    expect(await readWelcome()).toBe("x");
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { resetEveningCore } from "../../src/lib/evenings/reset";
import { admin, createGuest, resetDb } from "./helpers";

async function readText() {
  const { data, error } = await admin.from("event_settings").select("bonus_points_text").eq("id", 1).single();
  if (error) throw error;
  return data.bonus_points_text as string;
}

describe("event_settings.bonus_points_text", () => {
  beforeEach(resetDb);

  it("guest can read bonus_points_text", async () => {
    const g = await createGuest("Anna");
    const { data, error } = await g.client.from("event_settings").select("bonus_points_text").eq("id", 1).single();
    expect(error).toBeNull();
    expect(data?.bonus_points_text).toBe("");
  });

  it("guest cannot update it", async () => {
    const g = await createGuest("Anna");
    await g.client.from("event_settings").update({ bonus_points_text: "hack" }).eq("id", 1);
    expect(await readText()).toBe("");
  });

  it("reset_evening keeps it", async () => {
    await admin.from("event_settings").update({ bonus_points_text: "x" }).eq("id", 1);
    await resetEveningCore(admin);
    expect(await readText()).toBe("x");
  });
});

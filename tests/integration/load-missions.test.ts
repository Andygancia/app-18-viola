import { beforeEach, describe, expect, it } from "vitest";
import { flattenMissions } from "@/lib/missions/active";
import { loadMissions } from "@/lib/missions/load";
import { admin, createGuest, resetDb } from "./helpers";

async function insert<T = { id: number }>(table: string, row: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data as T;
}

describe("loadMissions", () => {
  beforeEach(resetDb);

  it("returns only the caller's own and own-team missions, also for a host", async () => {
    const host = await createGuest("host", { host: true });
    const g1 = await createGuest("anna");
    const g2 = await createGuest("bruno");
    const g3 = await createGuest("carla");

    const teamA = await insert("groups", { name: "Alfa" });
    const teamB = await insert("groups", { name: "Beta" });
    for (const [user, group] of [
      [g1.id, teamA.id],
      [g2.id, teamA.id],
      [g3.id, teamB.id],
    ] as const) {
      const { error } = await admin.from("group_members").insert({ user_id: user, group_id: group });
      if (error) throw error;
    }

    const solo = await insert("missions", { kind: "individual", title: "Solo", points: 10 });
    const secret = await insert("missions", { kind: "specific", title: "Segreta", points: 20, target_user_id: g1.id });
    const team = await insert("missions", { kind: "group", title: "Squadra", points: 30 });

    const a1 = await insert("assignments", { mission_id: solo.id, user_id: g1.id });
    await insert("assignments", { mission_id: solo.id, user_id: g2.id });
    await insert("assignments", { mission_id: solo.id, user_id: g3.id });
    const a1s = await insert("assignments", { mission_id: secret.id, user_id: g1.id });
    const aTeamA = await insert("assignments", { mission_id: team.id, group_id: teamA.id });
    await insert("assignments", { mission_id: team.id, group_id: teamB.id });

    const { error } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (error) throw error;

    const forHost = await loadMissions(host.client, host.id);
    expect(flattenMissions(forHost)).toEqual([]);
    expect(forHost.teammates).toEqual([]);
    expect(forHost.teamName).toBeNull();

    const forG1 = await loadMissions(g1.client, g1.id);
    expect(flattenMissions(forG1).map((m) => m.assignmentId).sort((a, b) => a - b)).toEqual(
      [a1.id, a1s.id, aTeamA.id].sort((a, b) => a - b),
    );
    expect(forG1.teamName).toBe("Alfa");
    expect(forG1.teammates).toHaveLength(1);
  });
});

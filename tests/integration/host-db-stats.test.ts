import { beforeEach, describe, expect, it } from "vitest";
import { createGuest, resetDb } from "./helpers";

beforeEach(resetDb);

describe("host_db_stats", () => {
  it("host gets stats", async () => {
    const host = await createGuest("Hosty", { host: true });
    const { data, error } = await host.client.rpc("host_db_stats");
    expect(error).toBeNull();
    expect(data.clients).toBeGreaterThanOrEqual(1);
    expect(data.max_connections).toBeGreaterThan(0);
    expect(data.active).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(Number(data.xact))).toBe(true);
    expect(typeof data.at).toBe("string");
  });

  it("guest is refused", async () => {
    const guest = await createGuest("Guesty");
    const { data, error } = await guest.client.rpc("host_db_stats");
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
});

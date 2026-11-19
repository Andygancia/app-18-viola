import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// No `runtime` export: Next 16 with cacheComponents rejects it, and Node.js is the default.

const headers = { "Cache-Control": "no-store" };

// Polled by the host dashboard: database load figures plus the measured rpc latency.
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers },
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_host")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile?.is_host) {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers });
  }

  const started = performance.now();
  const { data, error } = await supabase.rpc("host_db_stats");
  const dbMs = Math.round(performance.now() - started);
  if (error || !data) {
    return NextResponse.json(
      { error: "stats_unavailable" },
      { status: 500, headers },
    );
  }

  const stats = data as {
    active: number;
    clients: number;
    max_connections: number;
    xact: number | string;
    at: string;
  };
  return NextResponse.json(
    {
      dbActive: stats.active,
      dbClients: stats.clients,
      dbMax: stats.max_connections,
      xact: Number(stats.xact),
      at: stats.at,
      dbMs,
    },
    { headers },
  );
}

import { execSync } from "node:child_process";

// Reads the local Supabase stack's connection info and exposes it to tests.
export default function setup() {
  process.env.PIN_PEPPER ??= "test-pepper-0123456789abcdef0123456789abcdef";
  if (process.env.SUPABASE_TEST_URL) return;
  const out = execSync("npx supabase status -o env", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const env: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  process.env.SUPABASE_TEST_URL = env.API_URL;
  process.env.SUPABASE_TEST_ANON_KEY = env.ANON_KEY;
  process.env.SUPABASE_TEST_SERVICE_KEY = env.SERVICE_ROLE_KEY;
  process.env.SUPABASE_TEST_DB_URL = env.DB_URL;
}

// Usage: node --env-file=.env.local scripts/unlock-login.mjs "<nome>"
// Azzera i tentativi di accesso falliti di un nome (sblocca l'account). Serve
// NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nell'ambiente.
import { createClient } from "@supabase/supabase-js";

function die(message) {
  console.error(`Errore: ${message}`);
  process.exit(1);
}

const [rawName] = process.argv.slice(2);
if (!rawName) die('uso: npm run unlock-login -- "Nome"');

// Stessa normalizzazione di normalizeName in src/lib/auth/name.ts.
const loginName = rawName
  .normalize("NFD")
  .replace(/[̀-ͯ]/g, "")
  .replace(/\s+/g, " ")
  .trim()
  .toLowerCase();
if (loginName.length < 1 || loginName.length > 40) die("il nome deve avere da 1 a 40 caratteri");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  die("mancano NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (controlla .env.local)");
}
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data, error } = await admin
  .from("login_attempts")
  .delete()
  .eq("login_name", loginName)
  .select("login_name");
if (error) die(`sblocco fallito: ${error.message}`);

console.log(data && data.length > 0 ? `Sbloccato: ${loginName}` : `Nessun blocco per ${loginName}`);

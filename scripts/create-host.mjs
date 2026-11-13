// Usage: node --env-file=.env.local scripts/create-host.mjs "<nome>" <pin>
// Crea un account host (nome + PIN di 4 cifre). Serve NEXT_PUBLIC_SUPABASE_URL e
// SUPABASE_SERVICE_ROLE_KEY e PIN_PEPPER nell'ambiente. Logica duplicata da src/lib/guests/manage.ts.
import { createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function die(message) {
  console.error(`Errore: ${message}`);
  process.exit(1);
}

const [rawName, pin] = process.argv.slice(2);
if (!rawName || !pin) die('uso: npm run create-host -- "Tuo Nome" 1234');

const displayName = rawName.replace(/\s+/g, " ").trim();
const loginName = rawName
  .normalize("NFD")
  .replace(/[̀-ͯ]/g, "")
  .replace(/\s+/g, " ")
  .trim()
  .toLowerCase();
if (loginName.length < 1 || displayName.length > 40) die("il nome deve avere da 1 a 40 caratteri");
if (!/^\d{4}$/.test(pin)) die("il PIN deve avere esattamente 4 cifre");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  die("mancano NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (controlla .env.local)");
}
const pepper = process.env.PIN_PEPPER;
if (!pepper) die("manca PIN_PEPPER (controlla .env.local o passala sulla riga di comando)");
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: sameName, error: e1 } = await admin
  .from("profiles").select("id").eq("login_name", loginName).maybeSingle();
if (e1) die(`lettura profili fallita: ${e1.message}`);
if (sameName) die("esiste già un invitato con questo nome");
const { data: samePin, error: e2 } = await admin
  .from("guest_pins").select("user_id").eq("pin", pin).maybeSingle();
if (e2) die(`lettura PIN fallita: ${e2.message}`);
if (samePin) die("questo PIN è già in uso, scegline un altro");

const username = `g_${randomBytes(5).toString("hex")}`;
const { data: created, error: e3 } = await admin.auth.admin.createUser({
  email: `${username}@ospiti.festa.local`,
  password: `festa-pin-${createHmac("sha256", pepper).update(`${username}:${pin}`).digest("hex").slice(0, 32)}`,
  email_confirm: true,
});
if (e3 || !created.user) die(`creazione utente fallita: ${e3?.message ?? "sconosciuto"}`);
const id = created.user.id;

const { error: e4 } = await admin.from("profiles").insert({
  id,
  username,
  login_name: loginName,
  display_name: displayName,
  is_host: true,
  checked_in_at: new Date().toISOString(),
});
async function cleanup() {
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) console.error(`Attenzione: pulizia dell'utente ${id} fallita: ${error.message}`);
}
if (e4) {
  await cleanup();
  die(`creazione profilo fallita: ${e4.message}`);
}
const { error: e5 } = await admin.from("guest_pins").insert({ user_id: id, pin });
if (e5) {
  await cleanup();
  die(`salvataggio PIN fallito: ${e5.message}`);
}

console.log(`Host creato: ${displayName} (PIN ${pin})`);

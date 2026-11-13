# App Compleanno — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app mobile-first per un compleanno: registrazione/check-in via QR sulla navetta, regole e proposte canzoni, poi missioni (individuali, specifiche, di gruppo) verificate con foto e classifica finale.

**Architecture:** Next.js (App Router) su Vercel con server actions; Supabase per Postgres, Auth, Storage e Realtime. Le regole di accesso stanno nel database (RLS); le operazioni privilegiate (creazione account, assegnazione missioni) girano in server actions con la service role key. La logica di assegnazione casuale è in funzioni TypeScript pure, testate a unità.

**Tech Stack:** Next.js 15 + TypeScript + Tailwind CSS, `@supabase/supabase-js` + `@supabase/ssr`, Supabase CLI (locale, Docker) per migrazioni e test di integrazione, Vitest, `qrcode` per generare il QR, `@simplewebauthn/server` + `@simplewebauthn/browser` per le passkey (Task 12, opzionale), `web-push` per le notifiche (Task 13, opzionale).

**Spec:** `docs/superpowers/specs/2026-11-13-compleanno-app-design.md`

## Global Constraints

- Costo 0 €: solo Vercel Hobby + Supabase Free. Nessun servizio a pagamento, nessuna app store.
- Web app, non nativa; deve funzionare su Safari iOS e Chrome Android, layout mobile-first (larghezza 360 px).
- Tutta l'interfaccia in italiano; identificatori nel codice in inglese.
- Un solo evento: `event_settings` ha esattamente una riga con `id = 1`.
- Fasi: `arrival` → `missions` → `finished`.
- Username: 3–20 caratteri `[a-z0-9_.]`, salvato minuscolo, unico. PIN: esattamente 6 cifre.
- Default: 3 missioni individuali per invitato, gruppi da 4, massimo 3 canzoni per invitato, `auto_approve = false`, `leaderboard_visible = false`.
- Foto: lato lungo max 1600 px, JPEG qualità 0.8, bucket privato `proofs`, percorso `{user_id}/{submission_uuid}.jpg`.
- Gli orari di scadenza si confrontano sempre con l'ora del server/database, mai con l'orologio del telefono.
- Senza notifiche push l'app deve restare pienamente usabile (le push sono un'aggiunta).
- Username + PIN resta sempre disponibile come metodo di accesso; le passkey (Face ID / Touch ID) sono solo un'aggiunta.
- La service role key esiste solo lato server (`SUPABASE_SERVICE_ROLE_KEY`, mai con prefisso `NEXT_PUBLIC_`).

## Review Focus

1. **Invitato che perde la sessione o cambia telefono** → rientra con username + PIN da `/login` e ritrova profilo, canzoni e missioni. (Task 3: test `login after register returns same profile`.)
2. **Username già preso / doppia registrazione** → messaggio "Username già in uso", nessun secondo account e nessun account auth orfano. (Task 3: test `duplicate username is rejected without orphan auth user`.)
3. **Invitato che arriva dopo l'avvio delle missioni** → riceve subito le missioni individuali ed entra nel gruppo più piccolo. (Task 6: test `late joiner gets missions and smallest group`.)
4. **Doppio invio o doppia approvazione della stessa missione** → al massimo una submission attiva (`pending`/`approved`) per assegnazione; i punti non vengono contati due volte. (Task 2: test `second active submission for same assignment fails`; Task 10: test `points counted once per assignment`.)
5. **Invitato che legge missioni/foto altrui o si auto-approva** → RLS lo impedisce. (Task 2: test `guest cannot approve own submission`, `guest cannot read other guest submissions`.)

---

## File Structure

```
compleanno-app/
  package.json, next.config.ts, tailwind/postcss config, vitest.config.ts, .env.example
  supabase/
    config.toml                      # generato da `supabase init`
    migrations/0001_schema.sql       # tabelle, vincoli, indici
    migrations/0002_rls.sql          # is_host(), policy RLS, bucket + policy storage
    migrations/0003_functions.sql    # trigger limite canzoni, trigger auto-approve, leaderboard()
    migrations/0004_timed_waves.sql  # waves, scadenze, release_wave, pg_cron (Task 9)
    migrations/0005_passkeys.sql     # tabelle passkeys e webauthn_challenges (Task 12)
    migrations/0006_notifications.sql # notifications, push_subscriptions, trigger, pg_net (Task 13)
    seed.sql                         # riga event_settings, sezioni info e missioni di esempio
  src/
    middleware.ts                    # refresh sessione, protezione /home e /host
    lib/supabase/browser.ts          # createBrowserClient
    lib/supabase/server.ts           # createServerClient (cookie)
    lib/supabase/admin.ts            # client service role (solo server)
    lib/auth/credentials.ts          # normalizeUsername, validatePin, usernameToEmail
    lib/auth/{passkey,session,passkey-actions}.ts  # WebAuthn e creazione sessione (Task 12)
    lib/missions/assign.ts           # pickIndividualMissions, buildGroups, pickSmallestGroup (pure)
    lib/missions/phase.ts            # startMissionsPhase, assignLateJoiner (admin client)
    lib/images/compress.ts           # fitWithin (pure), compressImage (browser)
    lib/time/remaining.ts            # remainingMs, formatRemaining (Task 9)
    lib/push/{support,dispatch,actions}.ts  # supporto push, invio web-push (Task 13)
    app/api/push/dispatch/route.ts   # chiamata dal DB via pg_net (Task 13)
    app/page.tsx                     # redirect a /home o /login
    app/join/page.tsx + actions.ts   # registerGuest
    app/login/page.tsx + actions.ts  # loginGuest
    app/home/page.tsx                # vista invitato, cambia per fase
    app/leaderboard/page.tsx
    app/host/layout.tsx              # guardia is_host + nav
    app/host/{page,guests,songs,info,missions,waves,review,leaderboard,qr,settings}/page.tsx
    app/host/actions.ts              # tutte le server actions host
    components/guest/{PhaseListener,RulesCard,SongForm,SongList,MissionList,SubmitProof,Countdown,PasskeyOffer}.tsx
    components/guest/{NotificationListener,NotificationBell,PushOptIn,InstallGuide}.tsx
    components/{PasskeyLoginButton,ServiceWorkerRegister}.tsx
  public/sw.js                       # service worker per le push (Task 13)
  tests/
    unit/{credentials,assign,compress}.test.ts
    integration/helpers.ts           # client admin/anon, createGuest(), resetDb()
    unit/{remaining,passkey,push-support}.test.ts
    integration/{rls,register,missions,waves,leaderboard,passkey,notifications}.test.ts
```

## Data Model (riferimento per tutti i task)

| Tabella | Colonne |
|---|---|
| `profiles` | `id uuid pk → auth.users on delete cascade`, `username text unique not null`, `display_name text not null`, `is_host bool default false`, `rules_accepted_at timestamptz`, `checked_in_at timestamptz default now()`, `created_at timestamptz default now()` |
| `event_settings` | `id int pk check (id = 1)`, `phase text check in ('arrival','missions','finished') default 'arrival'`, `join_code text not null`, `individual_per_player int default 3`, `group_size int default 4 check >= 2`, `max_songs_per_guest int default 3`, `auto_approve bool default false`, `leaderboard_visible bool default false` |
| `info_sections` | `id bigint identity pk`, `title text`, `body text` (markdown semplice), `position int`, `is_rule bool default false` |
| `song_requests` | `id bigint identity pk`, `user_id uuid → profiles`, `title text not null`, `artist text not null`, `link text`, `played bool default false`, `created_at` |
| `missions` | `id bigint identity pk`, `kind text check in ('individual','specific','group')`, `title`, `description`, `points int check > 0`, `requires_photo bool default true`, `target_user_id uuid → profiles` (obbligatorio se e solo se `kind = 'specific'`), `active bool default true`; da Task 9: `duration_minutes`, `deadline_at`, `wave_id` |
| `groups` | `id bigint identity pk`, `name text` |
| `group_members` | `group_id → groups on delete cascade`, `user_id → profiles pk` (un gruppo per persona) |
| `assignments` | `id bigint identity pk`, `mission_id → missions`, `user_id uuid null`, `group_id bigint null`, check esattamente uno dei due non nullo, `unique(mission_id, user_id)`, `unique(mission_id, group_id)`; da Task 9: `released_at`, `expires_at`; da Task 13: `reminded_at` |
| `waves` (Task 9) | `id`, `name`, `status` draft/scheduled/released, `scheduled_at`, `released_at`, `target_mode` all/random, `target_count` |
| `notifications`, `push_subscriptions` (Task 13) | vedi Task 13 |
| `submissions` | `id uuid pk default gen_random_uuid()`, `assignment_id → assignments`, `submitted_by → profiles`, `photo_path text`, `note text`, `status text check in ('pending','approved','rejected') default 'pending'`, `created_at`, `reviewed_at`; indice unico parziale su `assignment_id where status in ('pending','approved')` |

---

### Task 1: Scaffold progetto

**Files:**
- Create: `compleanno-app/` (Next.js), `vitest.config.ts`, `.env.example`, `src/lib/supabase/{browser,server,admin}.ts`, `src/middleware.ts`, `tests/unit/smoke.test.ts`

**Interfaces:**
- Produces:
  - `createClient(): SupabaseClient` in `browser.ts` (usa `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
  - `async createClient(): Promise<SupabaseClient>` in `server.ts` (cookie di `next/headers`)
  - `createAdminClient(): SupabaseClient` in `admin.ts`, inizia con `import "server-only"`, usa `SUPABASE_SERVICE_ROLE_KEY`
  - script npm: `test` (vitest unit), `test:int` (vitest `tests/integration`, sequenziale), `db:reset` (`supabase db reset`)

- [ ] **Step 1:** In `/Users/andygancia/Desktop/claude` eseguire `npx create-next-app@latest compleanno-app --ts --tailwind --app --src-dir --eslint --import-alias "@/*" --use-npm`, poi `cd compleanno-app && git init`.
- [ ] **Step 2:** `npm i @supabase/supabase-js @supabase/ssr qrcode server-only` e `npm i -D vitest @types/qrcode supabase`. `npx supabase init`.
- [ ] **Step 3:** `vitest.config.ts` con alias `@` → `src`, `environment: "node"`; `tests/unit/smoke.test.ts` con `expect(1 + 1).toBe(2)`. Integration config: `fileParallelism: false`, `include: ["tests/integration/**/*.test.ts"]` quando lanciata con `test:int`.
- [ ] **Step 4:** Scrivere i tre client Supabase e `middleware.ts` secondo il pattern ufficiale `@supabase/ssr` (refresh sessione); il middleware reindirizza a `/login` chi non è autenticato su `/home` e `/host/*`. `.env.example` con le tre variabili.
- [ ] **Step 5:** `npm test` → PASS; `npm run build` → build riuscita.
- [ ] **Step 6:** Commit `chore: scaffold Next.js + Supabase + Vitest`.

---

### Task 2: Schema database, RLS e test di sicurezza

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `0002_rls.sql`, `supabase/seed.sql`, `tests/integration/helpers.ts`, `tests/integration/rls.test.ts`

**Interfaces:**
- Produces:
  - Tabelle della sezione Data Model.
  - `public.is_host(): boolean` — `security definer`, `stable`, legge `profiles.is_host` per `auth.uid()`.
  - Bucket storage `proofs` privato.
  - `helpers.ts`: `admin` (client service role verso Supabase locale), `async createGuest(username: string, opts?: { host?: boolean }): Promise<{ id: string; client: SupabaseClient }>` (crea utente auth con email `${username}@ospiti.festa.local` + PIN `"123456"`; il Task 3 introdurrà `usernameToEmail` e aggiornerà l'helper per usarla, inserisce `profiles`, ritorna client autenticato), `async resetDb(): Promise<void>` (svuota tabelle applicative e utenti auth, reimposta `event_settings` ai default).

Policy RLS (tutte le tabelle con RLS attivo):

| Tabella | Invitato | Host |
|---|---|---|
| `profiles` | select tutti; update solo propria riga e senza cambiare `is_host` (with check `is_host = false`) | tutto |
| `event_settings` | select | update |
| `info_sections` | select | tutto |
| `song_requests` | insert/select/delete proprie (`user_id = auth.uid()`) | select, update |
| `missions` | select solo se esiste un'assegnazione propria o del proprio gruppo **e** `phase <> 'arrival'` | tutto |
| `groups`, `group_members` | select solo il proprio gruppo e i suoi membri, se `phase <> 'arrival'` | tutto |
| `assignments` | select proprie o del proprio gruppo, se `phase <> 'arrival'` | tutto |
| `submissions` | insert se l'assegnazione è propria/del gruppo, `submitted_by = auth.uid()`, `phase = 'missions'` (nessuna condizione su `status`: lo forza il trigger qui sotto); select proprie/del gruppo | select, update |

Trigger `set_submission_status` (`before insert on submissions`, in `0002_rls.sql`): ignora i valori inviati dal client e imposta `status = 'pending'`, `reviewed_at = null`. (Serve perché il `WITH CHECK` delle policy viene valutato dopo i trigger BEFORE; il Task 7 estende questo trigger per l'auto-approvazione.)
| storage `proofs` | insert e select dove il primo segmento del path = `auth.uid()` | select tutto |

- [ ] **Step 1: Test che falliscono** — `rls.test.ts` (prima di ogni test `resetDb()`, poi phase impostata a `missions` via `admin`):
  - `guest cannot approve own submission`: invitato A inserisce submission sulla propria assegnazione; `update({status:'approved'})` con il client di A → 0 righe aggiornate; rilettura via admin → `status === 'pending'`.
  - `guest cannot read other guest submissions`: B fa select delle submission → non contiene quella di A.
  - `guest cannot make himself host`: A `update({is_host:true})` sul proprio profilo → errore o 0 righe; admin rilegge `is_host === false`.
  - `guest cannot see missions during arrival`: con phase `arrival`, A select `missions` → array vuoto.
  - `second active submission for same assignment fails`: seconda insert `pending` sulla stessa assegnazione → errore con `code === "23505"`.
  - `guest cannot insert approved submission`: insert con `status: 'approved'` → la riga salvata ha `status === 'pending'`.
  - `group member sees group assignment`: A e B nello stesso gruppo, assegnazione di gruppo → entrambi la vedono; C (altro gruppo) no.
- [ ] **Step 2:** `npx supabase start` poi `npm run test:int -- rls` → FAIL (tabelle inesistenti).
- [ ] **Step 3:** Scrivere `0001_schema.sql` e `0002_rls.sql` secondo Data Model e tabella policy. `seed.sql`: riga `event_settings` con `join_code = 'FESTA2026'`, 2 sezioni info segnaposto (`is_rule = true` per una), 6 missioni individuali e 2 di gruppo di esempio.
- [ ] **Step 4:** `npm run db:reset && npm run test:int -- rls` → PASS.
- [ ] **Step 5:** Commit `feat(db): schema, RLS policies and security tests`.

---

### Task 3: Registrazione via QR e login

**Files:**
- Create: `src/lib/auth/credentials.ts`, `tests/unit/credentials.test.ts`, `src/app/join/page.tsx`, `src/app/join/actions.ts`, `src/app/login/page.tsx`, `src/app/login/actions.ts`, `src/app/page.tsx`, `tests/integration/register.test.ts`

**Interfaces:**
- Consumes: `createAdminClient`, `createClient` (server), helpers di Task 2.
- Produces:
  - `normalizeUsername(raw: string): string | null` — trim + minuscolo; `null` se non rispetta `^[a-z0-9_.]{3,20}$`
  - `validatePin(pin: string): boolean` — `^\d{6}$`
  - `usernameToEmail(username: string): string` — `${username}@${GUEST_EMAIL_DOMAIN}`, costante esportata `GUEST_EMAIL_DOMAIN = "ospiti.festa.local"`
  - `registerGuest(input: { code: string; displayName: string; username: string; pin: string }): Promise<{ ok: true } | { ok: false; error: RegisterError }>` con `type RegisterError = "invalid_code" | "invalid_username" | "invalid_pin" | "invalid_name" | "username_taken" | "unknown"`
  - `loginGuest(input: { username: string; pin: string }): Promise<{ ok: true } | { ok: false; error: "invalid_credentials" }>`

`registerGuest`: valida input → confronta `code` con `event_settings.join_code` → `admin.auth.admin.createUser({ email, password: pin, email_confirm: true })` → insert `profiles` → se l'insert fallisce per username duplicato, elimina l'utente auth appena creato e ritorna `username_taken` → `signInWithPassword` con il client server (imposta i cookie) → se `phase = 'missions'` chiama `assignLateJoiner(userId)` (Task 6; fino ad allora lasciare la chiamata dietro un `if` che verrà collegato lì) → `redirect("/home")`. Se `createUser` fallisce perché l'email esiste già → `username_taken`.

Messaggi UI: `invalid_code` "QR non valido, chiedi all'organizzatore"; `username_taken` "Username già in uso"; `invalid_username` "Username: 3–20 caratteri, solo lettere, numeri, punto e underscore"; `invalid_pin` "Il PIN deve avere 6 cifre"; `invalid_credentials` "Username o PIN errati".

- [ ] **Step 1: Unit test** `credentials.test.ts`: `normalizeUsername("  Marco_R ")` → `"marco_r"`; `"ab"` → `null`; `"marco rossi"` → `null`; `"a".repeat(21)` → `null`; `validatePin("123456")` true, `"12345"` false, `"12a456"` false; `usernameToEmail("marco")` → `"marco@ospiti.festa.local"`.
- [ ] **Step 2:** `npm test -- credentials` → FAIL.
- [ ] **Step 3:** Implementare `credentials.ts`; aggiornare `tests/integration/helpers.ts` per usare `usernameToEmail`.
- [ ] **Step 4:** `npm test -- credentials` → PASS.
- [ ] **Step 5: Integration test** `register.test.ts` (chiama la logica di `registerGuest` estratta in una funzione `registerGuestCore(admin, input)` esportata dallo stesso file, senza cookie/redirect):
  - `wrong join code is rejected` → `{ ok:false, error:"invalid_code" }`, nessun profilo creato.
  - `register creates checked-in profile` → profilo con `checked_in_at` non nullo e `display_name` corretto.
  - `duplicate username is rejected without orphan auth user` → seconda registrazione `"marco"` → `username_taken`; `admin.auth.admin.listUsers()` contiene un solo utente con quell'email.
  - `login after register returns same profile` → `signInWithPassword` con email derivata + PIN su client anon nuovo → `auth.getUser()` ha lo stesso id.
- [ ] **Step 6:** `npm run test:int -- register` → FAIL, implementare `actions.ts` di join/login e le pagine (form con nome, username, PIN `inputMode="numeric"`, `code` letto da `searchParams` e passato nascosto; senza `code` mostrare il messaggio `invalid_code`), poi → PASS.
- [ ] **Step 7:** Verifica manuale: `npm run dev`, aprire `http://localhost:3000/join?code=FESTA2026`, registrarsi, arrivare su `/home` (pagina vuota ok), logout cancellando i cookie, rientrare da `/login`.
- [ ] **Step 8:** Commit `feat(auth): QR registration with username + PIN and login`.

---

### Task 4: Area invitato fase 1 — regole e canzoni

**Files:**
- Create: `supabase/migrations/0003_functions.sql` (parte canzoni), `src/app/home/page.tsx`, `src/components/guest/{PhaseListener,RulesCard,SongForm,SongList}.tsx`, `src/app/home/actions.ts`
- Test: `tests/integration/rls.test.ts` (aggiunte)

**Interfaces:**
- Produces:
  - Trigger `before insert on song_requests` che solleva eccezione con messaggio `song_limit_reached` se l'utente ha già `max_songs_per_guest` richieste.
  - `acceptRules(): Promise<void>` — imposta `rules_accepted_at = now()` sul proprio profilo.
  - `addSong(input: { title: string; artist: string; link?: string }): Promise<{ ok: true } | { ok: false; error: "song_limit_reached" | "invalid" }>` — title e artist non vuoti dopo trim, max 120 caratteri; link opzionale deve iniziare con `https://`.
  - `deleteSong(id: number): Promise<void>`
  - `<PhaseListener initialPhase={Phase} />` — client component che si iscrive a Realtime `postgres_changes` su `event_settings` e chiama `router.refresh()` quando `phase` cambia; esegue anche `router.refresh()` su `visibilitychange` → visibile. `type Phase = "arrival" | "missions" | "finished"` esportato da `src/lib/types.ts`.

`/home` (server component): legge profilo, settings, `info_sections` ordinate per `position`, canzoni proprie. In fase `arrival` mostra: saluto con `display_name`, `RulesCard` (sezioni, bottone "Ho letto le regole" finché `rules_accepted_at` è nullo), `SongForm` con contatore "x/3", `SongList` con elimina. In `missions`/`finished` mostra le regole in un pannello comprimibile e lascia spazio alla `MissionList` (Task 7). Abilitare la tabella `event_settings` nella publication `supabase_realtime` dentro `0003_functions.sql`.

- [ ] **Step 1: Test** in `rls.test.ts`: `song limit enforced` — con `max_songs_per_guest = 3`, la quarta insert dell'invitato fallisce con messaggio contenente `song_limit_reached`; `guest cannot read other guests songs` — B non vede le canzoni di A; host le vede tutte.
- [ ] **Step 2:** `npm run test:int -- rls` → FAIL sui nuovi test.
- [ ] **Step 3:** Scrivere trigger in `0003_functions.sql`, azioni e componenti.
- [ ] **Step 4:** `npm run db:reset && npm run test:int` → PASS.
- [ ] **Step 5:** Verifica manuale su viewport 375 px: accetta regole, aggiungi 3 canzoni, la quarta mostra "Hai raggiunto il limite di canzoni".
- [ ] **Step 6:** Commit `feat(guest): rules acknowledgement and song requests`.

---

### Task 5: Dashboard host fase 1

**Files:**
- Create: `src/app/host/layout.tsx`, `src/app/host/page.tsx`, `src/app/host/{guests,songs,info,qr,settings}/page.tsx`, `src/app/host/actions.ts`

**Interfaces:**
- Consumes: `createClient` (server); RLS host di Task 2.
- Produces (in `host/actions.ts`, ognuna verifica `is_host()` e altrimenti lancia `Error("forbidden")`):
  - `setCheckedIn(userId: string, checkedIn: boolean): Promise<void>`
  - `setSongPlayed(id: number, played: boolean): Promise<void>`
  - `upsertInfoSection(input: { id?: number; title: string; body: string; position: number; isRule: boolean }): Promise<void>`, `deleteInfoSection(id: number): Promise<void>`
  - `updateSettings(patch: Partial<{ joinCode: string; individualPerPlayer: number; groupSize: number; maxSongsPerGuest: number; autoApprove: boolean; leaderboardVisible: boolean }>): Promise<void>`
  - `async requireHost(): Promise<{ supabase: SupabaseClient; userId: string }>` — helper usato da layout e azioni; reindirizza a `/home` se non host.

Pagine: `/host` riepilogo (registrati, presenti, regole lette, canzoni, fase corrente); `/host/guests` tabella nome/username/orario check-in/regole lette con toggle presenza; `/host/songs` lista con chi l'ha proposta, filtro "non suonate", toggle suonata; `/host/info` editor sezioni (textarea + ordine); `/host/qr` QR grande generato con `qrcode.toDataURL(`${origin}/join?code=${joinCode}`, { width: 512 })` + URL in chiaro + bottone stampa; `/host/settings` form impostazioni (il cambio fase è in Task 6).

- [ ] **Step 1: Test** in `rls.test.ts`: `non-host cannot update settings` — invitato `update` su `event_settings` → 0 righe; `host can update settings` — host imposta `max_songs_per_guest = 5` → rilettura `5`.
- [ ] **Step 2:** `npm run test:int -- rls` → verificare: i test devono già passare grazie alle policy di Task 2; se falliscono, correggere `0002_rls.sql`.
- [ ] **Step 3:** Implementare `requireHost`, azioni e pagine.
- [ ] **Step 4:** Verifica manuale: impostare un utente host (`update profiles set is_host = true where username = '...'` nello SQL editor locale), aprire `/host/qr`, scansionare il QR col telefono sulla stessa rete puntando a `http://<ip-locale>:3000` (solo per test), registrarsi, vedere l'invitato in `/host/guests`. Un invitato che apre `/host` viene rimandato a `/home`.
- [ ] **Step 5:** Commit `feat(host): dashboard for guests, songs, info, QR and settings`.

---

### Task 6: Avvio fase missioni e assegnazione

**Files:**
- Create: `src/lib/missions/assign.ts`, `tests/unit/assign.test.ts`, `src/lib/missions/phase.ts`, `tests/integration/missions.test.ts`
- Modify: `src/app/host/actions.ts` (aggiunge `setPhase`), `src/app/host/settings/page.tsx` (bottoni fase), `src/app/join/actions.ts` (collega `assignLateJoiner`)

**Interfaces:**
- Consumes: `createAdminClient`, `requireHost`.
- Produces:
  - `type Rng = () => number` (in `[0,1)`), `shuffle<T>(items: T[], rng: Rng): T[]` (Fisher–Yates, non muta l'input)
  - `pickIndividualMissions(poolIds: number[], playerIds: string[], perPlayer: number, rng: Rng, existingUsage?: Map<number, number>): Map<string, number[]>`
  - `buildGroups(playerIds: string[], groupSize: number, rng: Rng): string[][]`
  - `pickSmallestGroup(groupSizes: { groupId: number; size: number }[], rng: Rng): number | null`
  - `startMissionsPhase(admin: SupabaseClient, rng?: Rng): Promise<{ players: number; groups: number; assignments: number }>`
  - `assignLateJoiner(admin: SupabaseClient, userId: string, rng?: Rng): Promise<void>`
  - `setPhase(phase: Phase): Promise<void>` (host action)

Algoritmo `pickIndividualMissions`: per ogni giocatore (in ordine casuale) scegliere `min(perPlayer, poolIds.length)` missioni distinte prendendo, tra quelle non ancora assegnate a lui, quelle con uso minimo (`existingUsage` + assegnazioni correnti), spareggio casuale. Pool vuoto → ogni giocatore riceve `[]`.

Algoritmo `buildGroups`: `k = max(1, round(n / groupSize))`, mescola i giocatori, distribuiscili round-robin in `k` gruppi (dimensioni che differiscono al massimo di 1). `n = 0` → `[]`.

`startMissionsPhase`: giocatori = profili non host con `checked_in_at` non nullo. Se esistono già gruppi/assegnazioni individuali o di gruppo (riavvio), non ricrearle: l'operazione è idempotente e assegna solo a chi non ha ancora missioni. Crea gruppi chiamati "Squadra 1..k", assegnazioni individuali, un'assegnazione per ogni coppia (gruppo, missione di gruppo attiva). Le missioni specifiche ottengono un'assegnazione per `target_user_id` (se non esiste già). Infine imposta `phase = 'missions'`.

`assignLateJoiner`: se il profilo ha già assegnazioni, non fa nulla; altrimenti `pickIndividualMissions` per lui con `existingUsage` dal DB, inserimento nel gruppo restituito da `pickSmallestGroup` (se nessun gruppo esiste, crea "Squadra 1") e assegnazioni di gruppo già presenti per quel gruppo sono condivise automaticamente.

`setPhase("missions")` chiama `startMissionsPhase`; `setPhase("finished")` e il ritorno a `arrival` cambiano solo il campo. UI: in `/host/settings` bottone "Avvia le missioni" con `confirm()` che riporta il riepilogo restituito, e "Chiudi la serata".

- [ ] **Step 1: Unit test** `assign.test.ts` (con rng deterministico, es. mulberry32 con seed fisso definito nel test):
  - `each player gets perPlayer distinct missions` — pool 10, 7 giocatori, perPlayer 3 → ogni lista ha 3 id distinti tutti nel pool.
  - `usage is balanced` — pool 6, 8 giocatori, perPlayer 3 → max uso − min uso ≤ 1.
  - `small pool gives whole pool` — pool 2, perPlayer 3 → ogni giocatore riceve 2 missioni.
  - `empty pool gives empty lists`.
  - `groups sizes differ by at most one` — per n in [1, 2, 5, 9, 13, 30] con groupSize 4: ogni giocatore compare esattamente una volta, dimensioni max − min ≤ 1.
  - `no players gives no groups` → `[]`.
  - `pickSmallestGroup returns smallest` — `[{1,4},{2,3},{3,4}]` → `2`; lista vuota → `null`.
- [ ] **Step 2:** `npm test -- assign` → FAIL. Implementare `assign.ts`. → PASS.
- [ ] **Step 3: Integration test** `missions.test.ts`:
  - `start phase assigns everyone` — 9 invitati check-in, seed (6 individuali, 2 di gruppo), 1 specifica per invitato A → dopo `startMissionsPhase`: phase `missions`, ogni invitato ha 3 assegnazioni individuali, A ha anche la specifica, 2 gruppi (round(9/4) = 2) con tutti gli invitati, ogni gruppo ha 2 assegnazioni di gruppo; l'host non è in nessun gruppo.
  - `start phase is idempotent` — seconda chiamata → stesso numero di righe in `assignments` e `groups`.
  - `late joiner gets missions and smallest group` — dopo l'avvio, nuovo invitato via `registerGuestCore` → 3 assegnazioni individuali, membro del gruppo che prima era più piccolo, vede le assegnazioni di quel gruppo.
- [ ] **Step 4:** `npm run test:int -- missions` → FAIL. Implementare `phase.ts`, `setPhase`, collegamento in `registerGuestCore`, bottoni UI. → PASS.
- [ ] **Step 5:** Commit `feat(missions): phase switch with random individual and group assignment`.

---

### Task 7: Missioni lato invitato e invio prova fotografica

**Files:**
- Create: `src/lib/images/compress.ts`, `tests/unit/compress.test.ts`, `src/components/guest/MissionList.tsx`, `src/components/guest/SubmitProof.tsx`
- Modify: `src/app/home/page.tsx`, `src/app/home/actions.ts`, `supabase/migrations/0003_functions.sql` (trigger auto-approve)
- Test: `tests/integration/missions.test.ts` (aggiunte)

**Interfaces:**
- Consumes: assegnazioni/gruppi di Task 6.
- Produces:
  - `fitWithin(width: number, height: number, maxSide: number): { width: number; height: number }` — mantiene le proporzioni, non ingrandisce, arrotonda all'intero.
  - `compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<Blob>` — `createImageBitmap(file, { imageOrientation: "from-image" })` → canvas → `toBlob("image/jpeg", quality)`; se la decodifica fallisce lancia `Error("unsupported_image")`.
  - `createSubmission(input: { assignmentId: number; photoPath: string | null; note?: string }): Promise<{ ok: true } | { ok: false; error: "already_submitted" | "phase_closed" | "unknown" }>` — mappa `23505` → `already_submitted`, violazione RLS con phase ≠ `missions` → `phase_closed`.
  - Estensione del trigger `set_submission_status` di Task 2 (`create or replace function` in `0003_functions.sql`): se `event_settings.auto_approve` è vero imposta `status = 'approved'`, `reviewed_at = now()`, altrimenti `pending` come prima.

`SubmitProof` (client): input `type="file" accept="image/*" capture="environment"`, anteprima, comprime, genera `submissionId = crypto.randomUUID()`, carica con il client browser su `proofs/{userId}/{submissionId}.jpg`, poi chiama `createSubmission`. Se l'upload fallisce mostra "Caricamento non riuscito, riprova" e mantiene la foto selezionata per ritentare senza riscattarla. Per missioni con `requires_photo = false` mostra solo il bottone "Fatto" (photoPath `null`).

`MissionList`: tre sezioni "Le tue missioni", "Missioni speciali per te", "Missioni della tua squadra" (con i nomi dei compagni), ogni card con titolo, descrizione, punti, stato (`da fare` / `in revisione` / `approvata ✓` / `rifiutata – riprova`). Per le missioni di gruppo lo stato è condiviso tra i membri. In fase `finished` nessun bottone di invio, messaggio "La serata è chiusa".

- [ ] **Step 1: Unit test** `compress.test.ts`: `fitWithin(4032, 3024, 1600)` → `{1600, 1200}`; `fitWithin(3024, 4032, 1600)` → `{1200, 1600}`; `fitWithin(800, 600, 1600)` → `{800, 600}`; `fitWithin(1601, 1, 1600)` → `{1600, 1}`.
- [ ] **Step 2:** `npm test -- compress` → FAIL, implementare `compress.ts` → PASS.
- [ ] **Step 3: Integration test** in `missions.test.ts`:
  - `group submission visible to all members` — A invia per l'assegnazione di gruppo; B (stesso gruppo) vede la submission `pending`; B prova a inviare per la stessa assegnazione → `23505`.
  - `auto approve marks submission approved` — con `auto_approve = true` la nuova submission ha `status === 'approved'`.
  - `submission rejected when phase finished` — phase `finished` → insert dell'invitato fallisce.
  - `rejected submission allows resubmit` — host imposta `rejected`; nuova insert dell'invitato riesce.
- [ ] **Step 4:** `npm run test:int -- missions` → FAIL, implementare trigger, azione, componenti → PASS.
- [ ] **Step 5:** Verifica manuale da telefono reale (iPhone Safari e un Android) tramite tunnel o deploy di prova: scatto foto, upload, stato "in revisione"; con modalità aereo durante l'upload compare il messaggio di riprova e il secondo tentativo riesce.
- [ ] **Step 6:** Commit `feat(guest): mission list and photo proof submission`.

---

### Task 8: Gestione missioni e revisione prove (host)

**Files:**
- Create: `src/app/host/missions/page.tsx`, `src/app/host/review/page.tsx`
- Modify: `src/app/host/actions.ts`

**Interfaces:**
- Consumes: `requireHost` (Task 5), `createAdminClient` (Task 1), tabelle `missions`/`assignments`/`submissions` (Task 2).
- Produces:
  - `upsertMission(input: { id?: number; kind: "individual" | "specific" | "group"; title: string; description: string; points: number; requiresPhoto: boolean; targetUserId?: string; active: boolean }): Promise<void>` — per `kind = "specific"` con fase già `missions`, crea anche l'assegnazione al target se manca.
  - `reviewSubmission(id: string, decision: "approved" | "rejected"): Promise<void>` — imposta `status`, `reviewed_at = now()`.
  - `getProofUrl(path: string): Promise<string>` — signed URL valida 1 ora (`storage.from("proofs").createSignedUrl(path, 3600)`).

`/host/missions`: tre tab (Individuali / Specifiche / Di gruppo), form crea/modifica, toggle attiva, per le specifiche select dell'invitato e vista "chi non ha ancora una missione specifica". Disattivare una missione non cancella assegnazioni già fatte. `/host/review`: coda delle `pending` dalla più vecchia, con foto (signed URL), titolo missione, punti, invitato o squadra, bottoni "Approva" / "Rifiuta"; tab "Già revisionate" per correggere una decisione (approvata → rifiutata e viceversa). Contatore delle pending visibile nella nav host.

- [ ] **Step 1: Test** in `missions.test.ts`: `host creates specific mission after start and target sees it` — fase `missions`, `upsertMission` (logica estratta in `upsertMissionCore(admin, input)`) per A → A vede la nuova assegnazione, B no. `host can read any proof` — host ottiene signed URL per un file caricato da A; B riceve errore su `download` dello stesso path.
- [ ] **Step 2:** `npm run test:int -- missions` → FAIL, implementare → PASS.
- [ ] **Step 3:** Verifica manuale: approvare e rifiutare dal telefono dell'host (la dashboard deve essere usabile a 375 px).
- [ ] **Step 4:** Commit `feat(host): mission management and proof review queue`.

---

### Task 9: Missioni a tempo e ondate

**Files:**
- Create: `supabase/migrations/0004_timed_waves.sql`, `src/lib/time/remaining.ts`, `tests/unit/remaining.test.ts`, `src/components/guest/Countdown.tsx`, `src/app/host/waves/page.tsx`, `tests/integration/waves.test.ts`
- Modify: `src/lib/missions/phase.ts` (escludere le missioni di un'ondata dall'avvio; ritardatari), `src/app/host/actions.ts`, `src/app/host/missions/page.tsx` (campi durata, scadenza, ondata), `src/components/guest/MissionList.tsx`, `src/app/home/actions.ts` (errore `expired`), `src/app/host/layout.tsx` (voce "Ondate"), `tests/integration/helpers.ts` (`resetDb` svuota `waves`)

**Interfaces:**
- Consumes: `startMissionsPhase`, `assignLateJoiner` (Task 6), `createSubmission` (Task 7), `upsertMission`, `requireHost` (Task 5/8).
- Produces:
  - Tabella `waves`: `id bigint identity pk`, `name text not null`, `status text check in ('draft','scheduled','released') default 'draft'`, `scheduled_at timestamptz null` (obbligatorio se `status = 'scheduled'`), `released_at timestamptz null`, `target_mode text check in ('all','random') default 'all'`, `target_count int null check > 0` (obbligatorio se `target_mode = 'random'`). RLS: solo host.
  - Colonne nuove su `missions`: `duration_minutes int null check > 0`, `deadline_at timestamptz null`, `wave_id bigint null → waves on delete set null`. Le missioni con `wave_id` non nullo possono essere solo `individual` o `group`.
  - Colonne nuove su `assignments`: `released_at timestamptz not null default now()`, `expires_at timestamptz null`.
  - Trigger `set_assignment_expiry` (`before insert on assignments`): `expires_at = least(released_at + duration_minutes * interval '1 minute', deadline_at)` della missione (gli eventuali null ignorati; entrambi null → null). Vale per avvio, ritardatari, specifiche e ondate.
  - Policy insert di `submissions` estesa: l'assegnazione deve avere `expires_at is null or now() < expires_at`. Un invio fatto in tempo può essere approvato anche dopo la scadenza.
  - `public.release_wave(p_wave_id bigint): int` — `security definer`, `execute` revocato a `anon` e `authenticated` (la chiama solo il server con service role). Se l'ondata è già `released` ritorna 0 senza fare nulla. Altrimenti per ogni missione attiva dell'ondata: `individual` → un'assegnazione a ogni destinatario tra i profili non host con check-in (tutti, oppure `target_count` scelti con `order by random()`); `group` → un'assegnazione per gruppo (tutti, oppure `target_count` gruppi a caso). Con `random` lo stesso campione di destinatari vale per tutte le missioni individuali dell'ondata (e lo stesso per i gruppi). Imposta `status = 'released'`, `released_at = now()`. Ritorna il numero di assegnazioni create. Se la fase non è `missions` solleva `phase_not_missions`.
  - `public.release_due_waves(): int` — chiama `release_wave` per le ondate `scheduled` con `scheduled_at <= now()` e fase `missions`; ritorna quante ne ha lanciate. Job: `select cron.schedule('release-due-waves', '* * * * *', 'select public.release_due_waves()')` (estensione `pg_cron` attivata nella migrazione).
  - `remainingMs(expiresAt: string, nowMs: number, serverOffsetMs: number): number` — `max(0, Date.parse(expiresAt) - (nowMs + serverOffsetMs))`.
  - `formatRemaining(ms: number): string` — `"Scaduta"` se `ms <= 0`; `"m:ss"` sotto l'ora; `"h:mm:ss"` da un'ora in su (arrotondando per eccesso ai secondi).
  - `<Countdown expiresAt={string} serverNow={string} />` — calcola `serverOffsetMs = Date.parse(serverNow) - Date.now()` al mount, aggiorna ogni secondo, rosso sotto i 120 000 ms, chiama `router.refresh()` una volta quando arriva a 0.
  - Server actions host: `upsertWave(input: { id?: number; name: string; targetMode: "all" | "random"; targetCount?: number }): Promise<void>`, `releaseWaveNow(id: number): Promise<{ assignments: number }>`, `scheduleWave(id: number, scheduledAt: string | null): Promise<void>` (`null` → torna `draft`; un orario nel passato è rifiutato con `Error("scheduled_in_past")`).
  - `upsertMission` accetta in più `durationMinutes?: number | null`, `deadlineAt?: string | null`, `waveId?: number | null`.
  - `createSubmission` aggiunge l'errore `"expired"` (controlla `expires_at` prima dell'insert per dare il messaggio giusto; la policy resta la garanzia).

Modifiche alla logica esistente:
- `startMissionsPhase` assegna solo missioni con `wave_id is null`. Il pool delle individuali per l'estrazione casuale è anch'esso `wave_id is null`.
- `assignLateJoiner` assegna in più al nuovo arrivato le missioni individuali delle ondate `released` con `target_mode = 'all'` (le ondate di gruppo arrivano già tramite la squadra). `released_at` = adesso, quindi ha la durata intera.

UI:
- `PhaseListener` si iscrive anche agli `insert` su `assignments` (Realtime rispetta la RLS, quindi ogni invitato riceve solo le proprie e quelle della squadra) e chiama `router.refresh()`. `0004_timed_waves.sql` aggiunge `assignments` alla publication `supabase_realtime`.
- `MissionList`: le missioni con scadenza mostrano `Countdown`; stato `Scaduta` (grigia, niente bottone di invio) se scaduta senza invio valido; badge "Nuova!" se `released_at` è negli ultimi 10 minuti; ordinamento: scadenza più vicina prima, poi le altre. `serverNow` passato dal server component (`new Date().toISOString()`).
- `/host/waves`: elenco ondate con stato, numero di missioni, destinatari; crea/modifica; "Lancia ora" con `confirm()`; campo `datetime-local` per programmare (convertito con `new Date(value).toISOString()` nel browser, così vale il fuso orario del telefono dell'host); "Annulla programmazione". Le ondate `released` sono in sola lettura.
- `/host/missions`: nel form campi "Durata (minuti)", "Scadenza fissa" e select "Ondata" (solo per individuali e di gruppo; "Nessuna" = assegnata all'avvio).

- [ ] **Step 1: Unit test** `remaining.test.ts`: `formatRemaining(0)` → `"Scaduta"`; `formatRemaining(-5)` → `"Scaduta"`; `formatRemaining(59_001)` → `"1:00"`; `formatRemaining(14 * 60_000 + 59_000)` → `"14:59"`; `formatRemaining(3_723_000)` → `"1:02:03"`; `remainingMs("2026-12-01T20:10:00Z", Date.parse("2026-12-01T20:00:00Z"), 0)` → `600_000`; con `serverOffsetMs = 60_000` → `540_000`; dopo la scadenza → `0`.
- [ ] **Step 2:** `npm test -- remaining` → FAIL, implementare `remaining.ts` → PASS.
- [ ] **Step 3: Integration test** `waves.test.ts` (fase `missions` salvo dove indicato; per gli orari confrontare con tolleranza di 5 s):
  - `expiry computed from duration` — missione con `duration_minutes = 15` assegnata ad A → `expires_at ≈ released_at + 15 min`.
  - `absolute deadline caps duration` — durata 60, `deadline_at = now() + 10 min` → `expires_at ≈ deadline_at`.
  - `no limits means no expiry` → `expires_at` null.
  - `submission after expiry rejected` — admin porta `expires_at` nel passato → insert di A fallisce; `createSubmissionCore` (logica di `createSubmission` estratta con il client come parametro) ritorna `expired`.
  - `submission made in time can be approved after expiry` — A invia, poi `expires_at` nel passato, host approva → `status === 'approved'`.
  - `wave missions not assigned at start` — missione individuale con `wave_id` → nessuna assegnazione dopo `startMissionsPhase`.
  - `release all wave assigns every player and group` — 6 invitati, 2 squadre, ondata con 1 individuale + 1 di gruppo → 6 + 2 assegnazioni, `status = 'released'`.
  - `release random wave assigns target_count players` — `target_count = 2` → esattamente 2 invitati distinti ricevono la missione.
  - `release is idempotent` — seconda `release_wave` → ritorna 0, nessuna nuova riga.
  - `release before missions phase fails` — fase `arrival` → errore `phase_not_missions`.
  - `due scheduled waves are released` — un'ondata con `scheduled_at` nel passato e una nel futuro → `release_due_waves()` ritorna 1 e solo la prima è `released`.
  - `late joiner gets released all-waves` — ondata `all` già lanciata, nuovo invitato → riceve la missione dell'ondata con `expires_at` calcolato dal suo `released_at`; un'ondata `random` già lanciata non gli viene assegnata.
  - `guest cannot release waves` — invitato chiama `rpc("release_wave", { p_wave_id })` → errore di permesso.
  - `guest cannot read waves` — select su `waves` → vuoto.
- [ ] **Step 4:** `npm run db:reset && npm run test:int -- waves` → FAIL. Scrivere `0004_timed_waves.sql`, aggiornare `phase.ts`, azioni host e `createSubmission` → PASS. Rilanciare tutta la suite `npm run test:int` → PASS (le modifiche a `phase.ts` non devono rompere `missions.test.ts`).
- [ ] **Step 5:** Implementare `Countdown`, aggiornare `MissionList`, `/host/missions`, `/host/waves`. `npm run build` → OK.
- [ ] **Step 6:** Verifica manuale: missione di 2 minuti → il conto alla rovescia diventa rosso e allo zero la card passa a "Scaduta" senza ricaricare; ondata programmata a +2 minuti → compare sui telefoni entro ~1 minuto dall'orario (il cron gira ogni minuto) con il badge "Nuova!".
- [ ] **Step 7:** Commit `feat(missions): timed missions and mission waves`.

---

### Task 10: Punteggi e classifica

**Files:**
- Modify: `supabase/migrations/0003_functions.sql` (funzione `leaderboard`)
- Create: `src/app/leaderboard/page.tsx`, `src/app/host/leaderboard/page.tsx`, `tests/integration/leaderboard.test.ts`
- Modify: `src/app/home/page.tsx` (punti personali + link classifica), `src/app/host/guests/page.tsx` (colonna punti)

**Interfaces:**
- Produces: `public.leaderboard(): table(user_id uuid, display_name text, points int, completed int)` — `security definer`; se il chiamante non è host e `leaderboard_visible` è falso solleva `leaderboard_hidden`. Include tutti i profili non host (anche con 0 punti), ordinati per `points desc, display_name asc`. Punti = somma `missions.points` sulle submission `approved` delle assegnazioni dell'utente più quelle dei gruppi di cui è membro; `completed` = numero di tali submission.

`/leaderboard`: podio dei primi 3 + lista, evidenzia l'utente corrente; se nascosta mostra "La classifica sarà svelata a fine serata". Si aggiorna con `router.refresh()` ogni 30 s. `/host/leaderboard`: stessa vista sempre visibile + toggle `leaderboardVisible` (usa `updateSettings`) e modalità "proiettore" a schermo intero con caratteri grandi.

- [ ] **Step 1: Test** `leaderboard.test.ts`:
  - `points sum individual and group` — A: individuale 10 approvata + individuale 5 pending + gruppo 20 approvata; B (stesso gruppo): niente individuale → A `30`, B `20`, `completed` A `2`, B `1`.
  - `points counted once per assignment` — submission rifiutata + nuova approvata sulla stessa assegnazione → conta una volta sola.
  - `zero point guests listed` — C senza invii compare con `0`.
  - `hidden for guests until visible` — invitato chiama `rpc("leaderboard")` → errore `leaderboard_hidden`; dopo `leaderboard_visible = true` → righe; host → righe sempre.
  - `host excluded from leaderboard`.
- [ ] **Step 2:** `npm run test:int -- leaderboard` → FAIL, implementare funzione e pagine → PASS.
- [ ] **Step 3:** Commit `feat: scoring and leaderboard with host reveal`.

---

### Task 11: Deploy gratuito e prova generale

**Files:**
- Create: `README.md` (setup, deploy, checklist serata), `public/manifest.webmanifest`, icone `public/icon-192.png`, `public/icon-512.png`
- Modify: `src/app/layout.tsx` (link manifest, `theme-color`, `lang="it"`)

- [ ] **Step 1:** PWA minima: manifest con `name`, `short_name`, `display: "standalone"`, `start_url: "/home"`, icone; metadata in `layout.tsx`. `npm run build` → OK.
- [ ] **Step 2:** Creare progetto su supabase.com (Free, regione EU). `npx supabase link --project-ref <ref>` e `npx supabase db push`; eseguire `seed.sql` nello SQL editor cambiando `join_code` con un valore non indovinabile (es. 8 caratteri casuali).
- [ ] **Step 3:** Importare il repo su Vercel (Hobby) con le variabili `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. Deploy → URL `https://<nome>.vercel.app` risponde.
- [ ] **Step 4:** Registrare il proprio account da `/join?code=...` e renderlo host con `update profiles set is_host = true where username = '<tuo-username>';`.
- [ ] **Step 5: Prova generale** con almeno 3 telefoni (iOS e Android, rete mobile, non Wi‑Fi comune), spuntando nel README: registrazione da QR stampato; rientro da `/login` su un altro telefono; regole + canzoni; host vede tutto; avvio missioni → i telefoni passano alla fase 2 senza ricaricare; invio foto individuale e di gruppo; missione a tempo che scade; ondata lanciata a mano e una programmata; approvazione/rifiuto; registrazione tardiva; classifica nascosta → svelata; chiusura serata blocca gli invii.
- [ ] **Step 6:** Prova finita: `resetDb` equivalente in produzione (truncate tabelle applicative + elimina utenti di prova dal pannello Auth), lasciando missioni e sezioni info. Annotare nel README: riaprire il progetto Supabase entro 7 giorni dalla festa per evitare la pausa.
- [ ] **Step 7:** Commit `chore: PWA manifest, deploy docs and event checklist`.

---

### Task 12 (opzionale): Accesso con Face ID / Touch ID tramite passkey

Va eseguito dopo il Task 11 (deploy), così l'app funziona già interamente con username + PIN e le passkey si provano direttamente sul dominio Vercel. Decisione presa: si usa `@simplewebauthn/server` + `@simplewebauthn/browser`, non le funzioni WebAuthn di Supabase Auth (che finora le offrono come secondo fattore e non come accesso principale).

**Files:**
- Create: `supabase/migrations/0005_passkeys.sql`, `src/lib/auth/passkey.ts`, `src/lib/auth/session.ts`, `src/lib/auth/passkey-actions.ts`, `src/components/guest/PasskeyOffer.tsx`, `src/components/PasskeyLoginButton.tsx`, `tests/unit/passkey.test.ts`, `tests/integration/passkey.test.ts`
- Modify: `src/app/home/page.tsx` (mostra `PasskeyOffer`), `src/app/login/page.tsx` (mostra `PasskeyLoginButton` sopra il form PIN), `.env.example`, `README.md` (variabili e checklist)

**Interfaces:**
- Consumes: `createAdminClient`, `createClient` (server), `usernameToEmail` (Task 3).
- Produces:
  - Tabella `passkeys`: `id text pk` (credential ID base64url), `user_id uuid → profiles on delete cascade`, `public_key text` (base64url), `counter bigint default 0`, `transports text[]`, `created_at`, `last_used_at timestamptz`. RLS: l'invitato fa select/delete solo delle proprie; nessuna policy di insert/update (le scrive solo il server con service role).
  - Tabella `webauthn_challenges`: `id uuid pk default gen_random_uuid()`, `user_id uuid null`, `challenge text not null`, `kind text check in ('register','login')`, `expires_at timestamptz not null`. RLS attivo e nessuna policy (solo service role).
  - Variabili d'ambiente: `WEBAUTHN_RP_ID` (es. `nome.vercel.app`, `localhost` in sviluppo), `WEBAUTHN_ORIGIN` (es. `https://nome.vercel.app`), `WEBAUTHN_RP_NAME = "Festa"`.
  - `CHALLENGE_TTL_MS = 5 * 60 * 1000`; `isChallengeValid(expiresAt: Date, now: Date): boolean` (pura).
  - `consumeChallenge(admin: SupabaseClient, id: string, kind: "register" | "login"): Promise<{ challenge: string; userId: string | null } | null>` — legge ed elimina la riga in una sola operazione (`delete ... returning`); `null` se non esiste, è di un altro tipo o è scaduta. Una challenge si usa una volta sola.
  - `createSessionForUser(admin: SupabaseClient, supabase: SupabaseClient, userId: string): Promise<void>` in `session.ts` — legge l'email con `admin.auth.admin.getUserById`, chiama `admin.auth.admin.generateLink({ type: "magiclink", email })`, poi `supabase.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token })` sul client con i cookie. Nessuna email viene inviata.
  - `type VerifyLogin = typeof verifyAuthenticationResponse`, `type VerifyRegistration = typeof verifyRegistrationResponse` (iniettabili per i test).
  - `finishPasskeyLoginCore(admin: SupabaseClient, challengeId: string, response: AuthenticationResponseJSON, verify: VerifyLogin): Promise<{ ok: true; userId: string } | { ok: false; error: PasskeyError }>` e `finishPasskeyRegistrationCore(admin: SupabaseClient, userId: string, challengeId: string, response: RegistrationResponseJSON, verify: VerifyRegistration): Promise<{ ok: true } | { ok: false; error: PasskeyError }>`, con `type PasskeyError = "expired" | "unknown_passkey" | "verification_failed"`.
  - Server actions in `passkey-actions.ts` (la challenge id viaggia in un cookie `httpOnly`, `secure`, `sameSite=strict`, `maxAge` 300 s, nome `wa_challenge`):
    - `startPasskeyRegistration(): Promise<PublicKeyCredentialCreationOptionsJSON>` — richiede utente autenticato; opzioni: `authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" }`, `userName` = username, `userDisplayName` = display name, `excludeCredentials` = passkey già registrate.
    - `finishPasskeyRegistration(response: RegistrationResponseJSON): Promise<{ ok: true } | { ok: false; error: PasskeyError }>`
    - `startPasskeyLogin(): Promise<PublicKeyCredentialRequestOptionsJSON>` — `allowCredentials` vuoto (passkey rilevabili, l'utente non scrive lo username), `userVerification: "required"`.
    - `finishPasskeyLogin(response: AuthenticationResponseJSON): Promise<{ ok: true } | { ok: false; error: PasskeyError }>` — se ok chiama `createSessionForUser` e `redirect("/home")`.
    - `removeMyPasskeys(): Promise<void>`
  - `canUsePasskeys(): Promise<boolean>` (client, in `PasskeyLoginButton.tsx` ed esportata) — `!!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()`, `false` in caso di eccezione.

UI:
- `PasskeyOffer` su `/home`: mostrato solo se `canUsePasskeys()` è vero, l'utente non ha passkey e non ha premuto "Non ora" (flag in `localStorage`, letto/scritto dentro try/catch). Testo: "Vuoi entrare con Face ID o impronta la prossima volta?" con bottoni "Attiva" e "Non ora". Esito: "Fatto! Al prossimo accesso basta un tocco." oppure, in caso di errore o annullamento, "Non è stato possibile attivarlo, puoi continuare a usare il PIN." Se l'utente ha già una passkey, al suo posto compare un link piccolo "Disattiva Face ID" (`removeMyPasskeys`).
- `PasskeyLoginButton` su `/login`: bottone "Accedi con Face ID / impronta", nascosto se `canUsePasskeys()` è falso. Errori: `unknown_passkey` "Questa passkey non è più valida, entra con username e PIN"; `expired` / `verification_failed` / annullamento "Accesso non riuscito, riprova o usa il PIN". Il form username + PIN resta sempre visibile sotto.

- [ ] **Step 1:** `npm i @simplewebauthn/server @simplewebauthn/browser`; aggiungere le tre variabili a `.env.example` e `.env.local` (`WEBAUTHN_RP_ID=localhost`, `WEBAUTHN_ORIGIN=http://localhost:3000`).
- [ ] **Step 2: Unit test** `passkey.test.ts`: `isChallengeValid` vero 1 ms prima della scadenza, falso esattamente alla scadenza e dopo.
- [ ] **Step 3:** `npm test -- passkey` → FAIL, implementare `isChallengeValid` → PASS.
- [ ] **Step 4: Integration test** `passkey.test.ts` (dopo `resetDb()`, che va esteso per svuotare anche `passkeys` e `webauthn_challenges`; `verify` iniettato come `vi.fn()`):
  - `challenge is single use` — challenge `login` inserita via admin → prima `consumeChallenge` ritorna la challenge, la seconda `null`.
  - `expired challenge is rejected` — `expires_at` nel passato → `finishPasskeyLoginCore` ritorna `expired` e `verify` non viene chiamato.
  - `unknown credential is rejected` — `response.id` non presente in `passkeys` → `unknown_passkey`.
  - `failed verification is rejected` — `verify` ritorna `{ verified: false }` → `verification_failed`, `counter` invariato.
  - `successful login returns owner and updates counter` — passkey di A, `verify` ritorna `{ verified: true, authenticationInfo: { newCounter: 7 } }` → `{ ok: true, userId: A }`, `counter === 7`, `last_used_at` non nullo.
  - `registration stores passkey for user` — `verify` ritorna `{ verified: true, registrationInfo: { credential: { id, publicKey, counter: 0, transports: ["internal"] } } }` → riga in `passkeys` con `user_id = A`.
  - `session is created for the passkey owner` — `createSessionForUser(admin, anonClient, A)` → `anonClient.auth.getUser()` ritorna l'id di A.
  - `guest cannot read other guests passkeys` — B fa select su `passkeys` → non contiene quelle di A; B prova `insert` → errore RLS.
- [ ] **Step 5:** `npm run db:reset && npm run test:int -- passkey` → FAIL. Scrivere `0005_passkeys.sql`, `passkey.ts`, `session.ts`, `passkey-actions.ts` → PASS.
- [ ] **Step 6:** Implementare `PasskeyOffer` e `PasskeyLoginButton` (`startRegistration` / `startAuthentication` di `@simplewebauthn/browser`, gestendo `NotAllowedError` come annullamento). `npm run build` → OK.
- [ ] **Step 7:** Verifica manuale in locale su Mac con Touch ID (Safari o Chrome su `http://localhost:3000`): attiva passkey da `/home`, cancella i cookie, entra da `/login` con Touch ID.
- [ ] **Step 8:** Impostare su Vercel `WEBAUTHN_RP_ID` e `WEBAUTHN_ORIGIN` con il dominio di produzione, deploy. Verifica su iPhone (Face ID, Safari) e Android (impronta, Chrome): attiva, chiudi il browser, cancella i dati del sito, accedi con passkey. Aprire poi il link del QR da un'app lettore QR con browser interno: se le passkey non sono supportate il bottone non compare e il PIN funziona. Aggiungere questi punti alla checklist del README.
- [ ] **Step 9:** Commit `feat(auth): optional Face ID / Touch ID login with passkeys`.

---

### Task 13 (opzionale): Notifiche in app e push

Va eseguito dopo il Task 12: su iPhone le notifiche push funzionano solo dall'app aggiunta alla schermata Home, dove serve un nuovo login, e le passkey lo rendono un tocco. Decisione presa: le notifiche nascono **nel database** (una riga in `notifications` per destinatario); da lì partono sia l'avviso in app (Realtime) sia la push (trigger → `pg_net` → route Next.js → `web-push`). Nessun servizio esterno a pagamento.

**Files:**
- Create: `supabase/migrations/0006_notifications.sql`, `src/lib/push/support.ts`, `tests/unit/push-support.test.ts`, `src/lib/push/dispatch.ts`, `src/app/api/push/dispatch/route.ts`, `src/lib/push/actions.ts`, `public/sw.js`, `src/components/ServiceWorkerRegister.tsx`, `src/components/guest/{NotificationListener,NotificationBell,PushOptIn,InstallGuide}.tsx`, `tests/integration/notifications.test.ts`
- Modify: `release_wave` (ridefinita con `create or replace` in `0006_notifications.sql` per chiamare `notify_users`), `src/app/layout.tsx` (registra il service worker), `src/app/home/page.tsx` (campanella, `PushOptIn`, `NotificationListener`), `.env.example`, `README.md`, `tests/integration/helpers.ts` (`resetDb` svuota `notifications` e `push_subscriptions`)

**Interfaces:**
- Consumes: `release_wave` (Task 9), `assignments.expires_at` (Task 9), `submissions` (Task 7), `event_settings` (Task 2), `upsertMissionCore` (Task 8).
- Produces:
  - Tabella `notifications`: `id bigint identity pk`, `user_id uuid → profiles on delete cascade`, `kind text check in ('missions_started','wave_released','specific_mission','expiry_reminder','submission_reviewed','leaderboard_revealed')`, `title text`, `body text`, `url text default '/home'`, `created_at`, `read_at timestamptz null`. RLS: l'invitato fa select e update (solo `read_at`) delle proprie; insert solo dal server/trigger. Aggiunta alla publication `supabase_realtime`.
  - Tabella `push_subscriptions`: `id bigint identity pk`, `user_id uuid → profiles on delete cascade`, `endpoint text unique not null`, `p256dh text not null`, `auth text not null`, `created_at`. RLS: insert/select/delete proprie.
  - Colonna nuova `assignments.reminded_at timestamptz null`.
  - `public.notify_users(p_user_ids uuid[], p_kind text, p_title text, p_body text, p_url text default '/home'): int` — `security definer`, `execute` revocato a `anon`/`authenticated`; inserisce una riga per utente (esclusi gli host), ritorna quante.
  - Chi genera le notifiche (testi esatti):
    | Evento | Dove | Destinatari | Titolo | Testo |
    |---|---|---|---|---|
    | `phase` passa a `missions` | trigger `after update on event_settings` | tutti i non host | "Le missioni sono iniziate!" | "Apri l'app per scoprire le tue missioni." |
    | ondata lanciata | dentro `release_wave`, una notifica per utente per ondata | chi ha ricevuto almeno un'assegnazione (membri delle squadre incluse) | "Nuove missioni: {nome ondata}" | "Hai nuove missioni da completare." |
    | missione specifica creata a fase `missions` | trigger `after insert on assignments` quando la missione è `specific` e la fase è `missions` | il destinatario | "Una missione solo per te" | titolo della missione |
    | 5 minuti alla scadenza | `public.send_expiry_reminders(): int`, job `pg_cron` ogni minuto | assegnazioni con `expires_at` tra `now() + 4 min` e `now() + 5 min`, `reminded_at` nullo e nessuna submission `pending`/`approved`; poi imposta `reminded_at` | "Mancano 5 minuti!" | titolo della missione |
    | prova revisionata | trigger `after update of status on submissions` (solo da `pending` o verso `rejected`) | autore; per le missioni di gruppo tutti i membri | "Missione approvata ✓" / "Prova rifiutata" | titolo della missione (per il rifiuto + " – puoi riprovare") |
    | classifica svelata | trigger su `event_settings` quando `leaderboard_visible` passa a vero | tutti i non host | "La classifica è online!" | "Scopri chi ha vinto." |
    Le approvazioni automatiche (`auto_approve`) non generano notifiche.
  - Consegna push: trigger `after insert on notifications` che chiama `net.http_post(url := app_url || '/api/push/dispatch', headers := {"Authorization": "Bearer " || dispatch_secret, "Content-Type": "application/json"}, body := {"notificationId": id})`. `app_url` e `dispatch_secret` letti da Supabase Vault (`vault.decrypted_secrets`, nomi `app_url` e `push_dispatch_secret`); se mancano, il trigger non fa nulla (le notifiche in app funzionano comunque).
  - `dispatchNotification(admin: SupabaseClient, notificationId: number, send: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<{ statusCode: number }>): Promise<{ sent: number; removed: number }>` — payload JSON `{ title, body, url }`; elimina le sottoscrizioni che rispondono 404 o 410; gli altri errori vengono ignorati (log) senza bloccare gli altri invii.
  - `POST /api/push/dispatch` (route handler, runtime Node): 401 se l'header non è `Bearer ${PUSH_DISPATCH_SECRET}`; altrimenti `dispatchNotification` con `webpush.sendNotification` configurato con le chiavi VAPID; risponde `{ sent, removed }`.
  - Variabili d'ambiente: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (un `mailto:` scelto da chi fa il deploy), `PUSH_DISPATCH_SECRET` (stringa casuale ≥ 32 caratteri, uguale al segreto in Vault). Chiavi generate con `npx web-push generate-vapid-keys`.
  - `isIOS(userAgent: string, maxTouchPoints: number): boolean` — vero per iPhone/iPad/iPod, e per "Macintosh" con `maxTouchPoints > 1` (iPadOS).
  - `getPushSupport(env: { hasServiceWorker: boolean; hasPushManager: boolean; hasNotification: boolean; isIOS: boolean; isStandalone: boolean; permission: NotificationPermission | null }): "needs_install" | "unsupported" | "denied" | "granted" | "prompt"` — in quest'ordine: iOS non standalone → `needs_install`; manca una delle tre API → `unsupported`; poi il valore di `permission` (`"default"` → `prompt`).
  - Server actions in `push/actions.ts`: `savePushSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<void>` (upsert su `endpoint`, `user_id` = utente corrente), `deletePushSubscription(endpoint: string): Promise<void>`, `markNotificationsRead(): Promise<void>`.

UI:
- `public/sw.js`: evento `push` → `showNotification(title, { body, icon: "/icon-192.png", badge: "/icon-192.png", data: { url } })`; `notificationclick` → mette a fuoco una finestra già aperta dell'app oppure apre `data.url`.
- `ServiceWorkerRegister` (client, in `layout.tsx`): `navigator.serviceWorker.register("/sw.js")` se supportato.
- `NotificationListener`: si iscrive agli `insert` su `notifications` (Realtime, filtrati dalla RLS); per ognuna mostra un avviso a comparsa per 5 s con titolo e testo, suona un "ding" di 0,2 s generato con Web Audio (solo se l'utente ha già interagito con la pagina) e chiama `navigator.vibrate?.(200)`; poi `router.refresh()`.
- `NotificationBell` in alto su `/home`: numero di non lette, pannello con le ultime 20; aprendo il pannello chiama `markNotificationsRead`.
- `PushOptIn` su `/home`, in base a `getPushSupport`:
  - `needs_install` → `InstallGuide`: "Per ricevere le notifiche su iPhone: 1. tocca Condividi (il quadrato con la freccia) 2. scegli «Aggiungi alla schermata Home» 3. apri la Festa dall'icona e attiva le notifiche. Dovrai rientrare con il PIN o con Face ID." Bottone "Ho capito" (nasconde il riquadro, flag in `localStorage` dentro try/catch).
  - `prompt` → "Vuoi ricevere una notifica quando arrivano nuove missioni?" + bottone "Attiva notifiche": al tocco `Notification.requestPermission()`, poi `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: NEXT_PUBLIC_VAPID_PUBLIC_KEY })`, poi `savePushSubscription`.
  - `granted` → se non c'è una sottoscrizione la crea in silenzio; mostra "Notifiche attive" con link "Disattiva" (`unsubscribe` + `deletePushSubscription`).
  - `denied` → "Hai bloccato le notifiche. Puoi riattivarle dalle impostazioni del browser."
  - `unsupported` → niente (restano campanella e avvisi in app).

- [ ] **Step 1:** `npm i web-push` e `npm i -D @types/web-push`; generare le chiavi VAPID, aggiungere le variabili a `.env.example` e `.env.local`. Nel DB locale salvare in Vault `app_url = http://host.docker.internal:3000` e `push_dispatch_secret`.
- [ ] **Step 2: Unit test** `push-support.test.ts`:
  - `isIOS` vero per UA iPhone Safari; vero per UA "Macintosh" con `maxTouchPoints = 5`; falso per "Macintosh" con `maxTouchPoints = 0`; falso per Android Chrome.
  - `getPushSupport`: iOS non standalone → `needs_install` (anche se le API mancano); iOS standalone con API e `permission "default"` → `prompt`; Android senza `PushManager` → `unsupported`; `permission "denied"` → `denied`; `"granted"` → `granted`.
- [ ] **Step 3:** `npm test -- push-support` → FAIL, implementare `support.ts` → PASS.
- [ ] **Step 4: Integration test** `notifications.test.ts` (il trigger HTTP è inattivo nei test perché Vault non è configurato in `resetDb`):
  - `missions start notifies every player once` — 4 invitati + host, `startMissionsPhase` → 4 righe `missions_started`, nessuna per l'host.
  - `wave release notifies each recipient once` — ondata con 2 missioni individuali per tutti + 1 di gruppo → ogni invitato ha esattamente 1 notifica `wave_released`; con `target_mode random`, `target_count 2` solo i 2 scelti (e nessun altro) la ricevono.
  - `specific mission after start notifies target` — `upsertMissionCore` specifica per A in fase `missions` → A ha `specific_mission`, B nulla; la stessa operazione in fase `arrival` non notifica.
  - `expiry reminder sent once` — assegnazione con `expires_at = now() + 4.5 min` → due chiamate a `send_expiry_reminders()` → 1 notifica `expiry_reminder` totale.
  - `no reminder when already submitted` — come sopra ma con submission `pending` → 0 notifiche.
  - `review notifies submitter and group` — approvazione di una prova di gruppo → tutti i membri ricevono `submission_reviewed` con titolo "Missione approvata ✓".
  - `auto approve does not notify` — con `auto_approve = true` l'invio non crea notifiche.
  - `leaderboard reveal notifies all players`.
  - `guest sees only own notifications` — B non vede quelle di A; B non può inserire in `notifications`.
  - `dispatch removes gone subscriptions` — A ha 2 sottoscrizioni; `send` finto risponde 201 alla prima e 410 alla seconda → `{ sent: 1, removed: 1 }` e resta solo la prima.
  - `dispatch route rejects wrong secret` — `POST` della route con header sbagliato → 401.
- [ ] **Step 5:** `npm run db:reset && npm run test:int -- notifications` → FAIL. Scrivere `0006_notifications.sql`, `dispatch.ts`, la route, `actions.ts` → PASS. Rilanciare tutta la suite `npm run test:int` → PASS.
- [ ] **Step 6:** Implementare `sw.js`, `ServiceWorkerRegister`, `NotificationListener`, `NotificationBell`, `PushOptIn`, `InstallGuide`. `npm run build` → OK.
- [ ] **Step 7:** Produzione: impostare le variabili VAPID e `PUSH_DISPATCH_SECRET` su Vercel; in Supabase (SQL editor) salvare in Vault `app_url = https://<nome>.vercel.app` e `push_dispatch_secret`; `npx supabase db push`. Deploy.
- [ ] **Step 8:** Verifica manuale, aggiungendo i punti alla checklist del README:
  - Android/Chrome: "Attiva notifiche", chiudere Chrome, lanciare un'ondata dall'host → la notifica arriva; toccandola si apre `/home`.
  - iPhone in Safari: compare la guida; aggiungere alla Home, aprire dall'icona, rientrare (PIN o Face ID), attivare le notifiche, bloccare il telefono, lanciare un'ondata → la notifica arriva sulla schermata di blocco.
  - App aperta: arriva l'avviso a comparsa con il suono e la campanella si aggiorna.
  - Missione da 6 minuti → dopo circa 1 minuto arriva "Mancano 5 minuti!", una volta sola.
- [ ] **Step 9:** Commit `feat: in-app and push notifications for waves, deadlines and reviews`.

---

# Modifiche richieste il 2026-11-13 (Task 14–16)

Spec aggiornata: sezioni "Fase 1: invitati, accesso e presenza" e "Salva serata e reset serata". Questi task si eseguono sul branch esistente `feat/app`. Nessun database di produzione esiste ancora, ma per chiarezza le modifiche allo schema vanno in migrazioni nuove (0007, 0008, 0009).

Vincoli aggiuntivi (valgono per i Task 14–16):
- Niente più registrazione libera: gli account invitati li crea solo l'host. `/join` reindirizza a `/login`; il QR punta a `/login`.
- PIN: esattamente 4 cifre, unico tra tutti gli account (host compresi). Password Supabase derivata: `pinToPassword(pin) = "festa-pin-" + pin` (soddisfa il minimo di 6 caratteri di Supabase Auth).
- Nome di accesso: `normalizeName` = trim, spazi multipli → uno, minuscolo, accenti rimossi (NFD senza segni diacritici); unico (`profiles.login_name`). `display_name` conserva il nome come scritto dall'host (1–40 caratteri).
- Blocco: 5 tentativi falliti per lo stesso `login_name` → bloccato 5 minuti.
- Il primo login riuscito imposta `checked_in_at` (se nullo) e, se la fase è `missions`, chiama `assignLateJoiner`.

### Task 14: Invitati creati dall'host e accesso nome + PIN

**Files:**
- Create: `supabase/migrations/0007_host_guests.sql`, `src/lib/auth/name.ts`, `src/lib/guests/manage.ts`, `src/lib/auth/login.ts`, `scripts/create-host.mjs`, `tests/unit/name.test.ts`, `tests/integration/guests.test.ts`
- Modify: `src/lib/auth/credentials.ts` (aggiunge `pinToPassword`, `validatePin` → 4 cifre), `src/app/login/{page,actions,login-form}.tsx` (campi Nome + PIN), `src/app/join/*` (solo redirect a /login), `src/app/host/guests/page.tsx` (+ componenti client per crea/modifica/elimina), `src/app/host/actions.ts`, `src/app/host/qr/page.tsx` (URL `/login`), `src/app/host/settings/page.tsx` (via il join code), `supabase/seed.sql`, `tests/integration/helpers.ts` (`createGuest` crea anche login_name e PIN), `package.json` (script `create-host`), `README.md`
- Delete: `src/lib/auth/register.ts`, `tests/integration/register.test.ts` (sostituito da `guests.test.ts`) e ogni riferimento a `join_code`

**Interfaces:**
- Consumes: `assignLateJoiner(admin, userId)` (Task 6), `postLoginPath` (fix wave), `isRateLimitError` (fix wave), `requireHostForAction()` (Task 5).
- Produces:
  - Migrazione 0007: `profiles.login_name text not null unique` (check `char_length between 1 and 40`); default di `profiles.checked_in_at` → `null`; tabella `guest_pins(user_id uuid pk → profiles on delete cascade, pin text not null unique check (pin ~ '^\d{4}$'))` con RLS: select solo host, nessuna scrittura per authenticated; tabella `login_attempts(login_name text pk, failures int not null default 0, locked_until timestamptz)` con RLS attivo e nessuna policy; `revoke update (display_name) on profiles from authenticated` (gli invitati aggiornano solo `rules_accepted_at`); `alter table event_settings drop column join_code`.
  - `normalizeName(raw: string): string | null` (null se vuoto o > 40 caratteri dopo trim).
  - `pinToPassword(pin: string): string`; `validatePin(pin)` vero solo per `^\d{4}$`.
  - `generatePin(taken: Set<string>, rng?: () => number): string` — 4 cifre (con zeri iniziali) non in `taken`; lancia `Error("no_pins_left")` se sono finiti.
  - In `src/lib/guests/manage.ts` (moduli normali, client admin come parametro):
    - `createGuestCore(admin, input: { name: string; pin?: string; isHost?: boolean }): Promise<{ ok: true; id: string; pin: string } | { ok: false; error: "invalid_name" | "invalid_pin" | "name_taken" | "pin_taken" }>` — `username` interno generato (`"g_" + 10 hex`), email `usernameToEmail(username)`, `admin.auth.admin.createUser({ email, password: pinToPassword(pin), email_confirm: true })`, poi insert in `profiles` (`checked_in_at` null) e `guest_pins`; se un passo dopo createUser fallisce elimina l'utente auth creato.
    - `updateGuestCore(admin, input: { id: string; name?: string; pin?: string })` stesso tipo di errori; un nuovo PIN aggiorna anche la password (`admin.auth.admin.updateUserById`).
    - `deleteGuestCore(admin, id: string): Promise<void>` — rifiuta di eliminare un host (`Error("cannot_delete_host")`), elimina l'utente auth (cascata).
  - `loginWithNameCore(admin, signIn: (email: string, password: string) => Promise<{ error: unknown | null }>, input: { name: string; pin: string }): Promise<{ ok: true; userId: string } | { ok: false; error: "invalid_credentials" | "locked" | "rate_limited" }>` in `src/lib/auth/login.ts`: nome sconosciuto e PIN sbagliato danno lo stesso `invalid_credentials` e contano entrambi come tentativo; blocco con `login_attempts`; al successo azzera i tentativi, imposta `checked_in_at` se nullo e chiama `assignLateJoiner` se era il primo check-in e la fase è `missions` (errore loggato, login comunque riuscito).
  - Server action `loginAction` usa `loginWithNameCore` con `signInWithPassword` del client con cookie, poi `redirect(await postLoginPath(...))`. Messaggi: `invalid_credentials` "Nome o PIN errati", `locked` "Troppi tentativi, riprova tra qualche minuto", `rate_limited` "Troppi tentativi, riprova tra un minuto".
  - Host actions: `createGuest(input: { name: string; pin?: string })`, `updateGuest(input: { id: string; name?: string; pin?: string })`, `deleteGuest(id: string)`, `suggestPin(): Promise<string>` — tutte `requireHostForAction()` poi client admin; ritornano i risultati dei core (nessun errore lanciato per i casi previsti).
  - `scripts/create-host.mjs <nome> <pin>`: crea un account host (stessa logica di `createGuestCore` con `is_host = true` e `checked_in_at = now()`), legge `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` dall'ambiente; script npm `"create-host": "node --env-file=.env.local scripts/create-host.mjs"`. Messaggi d'errore in italiano (nome o PIN già usati).

UI `/host/guests`: modulo "Aggiungi invitato" (Nome, PIN precompilato con `suggestPin`, bottone "Nuovo PIN"); tabella con nome, PIN, arrivato alle (orario o "—"), regole lette, punti, azioni "Modifica" (nome/PIN in linea) ed "Elimina" (con `confirm`). Ordinata per nome. Gli host compaiono con l'etichetta "host" e senza "Elimina".
UI `/login`: campi "Nome" e "PIN" (`inputMode="numeric"`, `maxLength={4}`), bottone passkey sopra come prima. Testo d'aiuto: "Nome e PIN te li dà l'organizzatore".

- [ ] **Step 1: Unit test** `name.test.ts`: `normalizeName("  Marco   Rossi ")` → `"marco rossi"`; `normalizeName("Nicolò")` → `"nicolo"`; `normalizeName("ÉLISA")` → `"elisa"`; `normalizeName("   ")` → `null`; nome di 41 caratteri → `null`; `generatePin(new Set())` ha 4 cifre; con `taken` che contiene tutti tranne `"0042"` → `"0042"`; con tutti i 10000 presi → lancia `no_pins_left`; `validatePin("0123")` vero, `"123"` / `"12345"` / `"12a4"` falsi.
- [ ] **Step 2:** `npm test -- name` → FAIL; implementare `name.ts`, `generatePin` (in `manage.ts` o `name.ts`), `pinToPassword`/`validatePin` → PASS.
- [ ] **Step 3: Integration test** `guests.test.ts`:
  - `host creates guest with suggested pin` — `createGuestCore(admin, { name: "Marco R." })` → ok, PIN di 4 cifre, profilo con `login_name = "marco r."` e `checked_in_at` nullo, riga in `guest_pins`.
  - `duplicate name or pin rejected` — stesso nome con maiuscole/accenti diversi → `name_taken`; PIN già usato → `pin_taken`; in entrambi i casi nessun utente auth in più.
  - `login with name and pin checks in` — `loginWithNameCore` con " marco r. " e il PIN → ok, stesso id, `checked_in_at` impostato; secondo login non cambia `checked_in_at`.
  - `wrong pin and unknown name give same error` → entrambi `invalid_credentials`.
  - `five failures lock the name` — 5 PIN sbagliati → il sesto tentativo, anche con PIN giusto, dà `locked`; dopo aver portato `locked_until` nel passato via admin il PIN giusto funziona e azzera i tentativi.
  - `pin change updates login` — `updateGuestCore` con nuovo PIN → il vecchio dà `invalid_credentials`, il nuovo funziona.
  - `first login during missions assigns late joiner` — fase `missions` già avviata, invitato creato dopo → al primo login riceve le missioni individuali e una squadra.
  - `guest cannot read pins` — un invitato fa select su `guest_pins` → vuoto; l'host vede tutte le righe.
  - `guest cannot rename self` — update di `display_name` dall'invitato → errore.
  - `host cannot be deleted` — `deleteGuestCore` su un host → `cannot_delete_host`.
- [ ] **Step 4:** `npm run db:reset && npm run test:int -- guests` → FAIL; scrivere la migrazione, i core, le azioni, aggiornare `helpers.ts` e tutti i test esistenti che usavano la registrazione → `npm run test:int` (intera suite) PASS.
- [ ] **Step 5:** Pagine `/login`, `/host/guests`, QR, settings, redirect di `/join`; rimuovere `register.ts` e i riferimenti a `join_code`. `npm run build` e lint OK.
- [ ] **Step 6:** README: nuovo flusso (crea l'host con `npm run create-host -- "Tuo Nome" 1234` in locale; in produzione con le variabili di produzione), crea gli invitati da `/host/guests`, il QR porta a `/login`; aggiornare la checklist della prova generale e le istruzioni di pulizia (anche `guest_pins`, `login_attempts`).
- [ ] **Step 7:** Commit `feat(auth): host-created guests with name + 4-digit PIN login`.

### Task 15: Salva serata (archivio)

**Files:**
- Create: `supabase/migrations/0008_saved_evenings.sql`, `src/lib/evenings/save.ts`, `src/app/host/evenings/page.tsx`, `src/app/host/evenings/[id]/page.tsx`, componente client per il modulo di salvataggio, `tests/unit/rank.test.ts`, `tests/integration/evenings.test.ts`
- Modify: `src/app/host/actions.ts`, `src/app/host/layout.tsx` (voce "Serate"), `tests/integration/helpers.ts` (`resetDb` svuota le nuove tabelle), `README.md`

**Interfaces:**
- Consumes: `public.leaderboard()` (Task 10, l'host può sempre chiamarla), `requireHostForAction()`.
- Produces:
  - Migrazione 0008: `saved_evenings(id bigint identity pk, name text not null check (char_length(btrim(name)) between 1 and 80), event_date date not null, created_at timestamptz default now())`; `saved_evening_guests(id bigint identity pk, evening_id bigint not null → saved_evenings on delete cascade, display_name text not null, checked_in_at timestamptz, points int not null, completed int not null, rank int not null)`. RLS: tutto solo host.
  - `rankRows(rows: { points: number }[]): number[]` — classifica "a pari merito" (punti 30, 20, 20, 10 → 1, 2, 2, 4); input già ordinato per punti decrescenti.
  - `saveEveningCore(client, input: { name: string; eventDate: string }): Promise<{ ok: true; id: number; guests: number } | { ok: false; error: "invalid" }>` — `eventDate` formato `YYYY-MM-DD`; righe da `rpc("leaderboard")` più `checked_in_at` da `profiles`; include tutti gli invitati non host (anche non arrivati: `checked_in_at` null).
  - Host action `saveEvening(input)` = `requireHostForAction()` + core con il client con cookie; `deleteSavedEvening(id: number)`.
- UI: `/host/evenings` con modulo "Salva serata" (nome, data precompilata con oggi nel fuso del telefono) ed elenco delle serate salvate (nome, data, numero invitati, arrivati) con link al dettaglio ed "Elimina" (con `confirm`). Dettaglio: tabella posizione, nome, arrivato alle (orario in `Europe/Rome` o "non arrivato"), punti, missioni completate.

- [ ] **Step 1: Unit test** `rank.test.ts`: `[30,20,20,10]` → `[1,2,2,4]`; `[]` → `[]`; `[0,0]` → `[1,1]`.
- [ ] **Step 2: Integration test** `evenings.test.ts`: `save snapshots guests` — 3 invitati (2 arrivati, 1 no), punti 10/0/0 → serata salvata con 3 righe, rank 1/2/2, `checked_in_at` null per chi non è arrivato; `snapshot is independent` — dopo il salvataggio si cambiano i punti/si elimina un invitato → le righe salvate non cambiano; `invalid input rejected` — nome vuoto o data non valida → `invalid`; `guests cannot read saved evenings` — select dall'invitato → vuoto.
- [ ] **Step 3:** RED → implementare migrazione, core, azioni, pagine → GREEN; intera suite, build, lint.
- [ ] **Step 4:** README (sezione "Dopo la festa": salva la serata prima del reset).
- [ ] **Step 5:** Commit `feat(host): save evening snapshots`.

### Task 16: Reset serata

**Files:**
- Create: `supabase/migrations/0009_reset_evening.sql`, `src/lib/evenings/reset.ts`, componente client `ResetEvening` in `src/components/host/`, `tests/integration/reset.test.ts`
- Modify: `src/app/host/actions.ts`, `src/app/host/settings/page.tsx` (sezione "Zona pericolosa" con link "Salva serata" e bottone "Reset serata"), `README.md` (la pulizia dopo la prova diventa "premi Reset serata"; restano solo le istruzioni manuali per lo storage se il reset fallisce)

**Interfaces:**
- Consumes: tabelle di tutti i task precedenti; `requireHostForAction()`.
- Produces:
  - `public.reset_evening(): uuid[]` — `security definer`, `set search_path = public`, `execute` solo a `service_role`. In una transazione: cancella submissions, assignments, group_members, groups, notifications, song_requests, login_attempts, webauthn_challenges; cancella passkeys, push_subscriptions e guest_pins degli utenti non host; cancella le missioni `specific`; ondate → `status = 'draft'`, `scheduled_at = null`, `released_at = null`; `event_settings` → `phase = 'arrival'`, `leaderboard_visible = false`. Non tocca missioni individuali/di gruppo, info_sections, impostazioni numeriche, serate salvate, profili e PIN degli host. Ritorna gli id dei profili non host.
  - `resetEveningCore(admin): Promise<{ guestsRemoved: number; photosRemoved: number }>` — chiama `rpc("reset_evening")`; elimina tutti gli oggetti del bucket `proofs` (elenca le cartelle e i file con `storage.list`, poi `remove` a blocchi di 100); poi elimina gli utenti auth restituiti (`admin.auth.admin.deleteUser`, cascata sui profili). Se l'eliminazione di un utente fallisce continua con gli altri e lo riporta nel log.
  - Host action `resetEvening(confirmText: string): Promise<{ ok: true; guestsRemoved: number; photosRemoved: number } | { ok: false; error: "confirm_mismatch" }>` — `requireHostForAction()`; procede solo se `confirmText === "RESET"`.
- UI `ResetEvening`: bottone rosso "Reset serata" → finestra con il testo "Cancella invitati, PIN, canzoni, foto, squadre, punti e notifiche. Missioni, ondate, regole e serate salvate restano. Hai salvato la serata?" + link a `/host/evenings` + campo "Scrivi RESET per confermare" + bottone "Azzera tutto" (abilitato solo con `RESET`); al termine mostra "Serata azzerata: N invitati e M foto eliminati".

- [ ] **Step 1: Integration test** `reset.test.ts`: prepara host + 3 invitati, canzoni, fase `missions` avviata, una submission con foto caricata nello storage, una missione specifica, un'ondata lanciata, una notifica, una serata salvata; poi `resetEveningCore(admin)` →
  - `guests and their data are gone` — profili e utenti auth restano solo per l'host; nessuna riga in songs/submissions/assignments/groups/group_members/notifications/guest_pins non host.
  - `missions waves and info are kept` — missioni individuali e di gruppo e info_sections invariate; missioni specifiche sparite; ondate `draft` senza orari.
  - `settings reset` — fase `arrival`, `leaderboard_visible` falso, le altre impostazioni invariate.
  - `photos removed` — il bucket `proofs` è vuoto; `photosRemoved` ≥ 1.
  - `host keeps access` — il login nome + PIN dell'host funziona ancora; la serata salvata esiste ancora.
  - `guest cannot call reset_evening` — `rpc("reset_evening")` dall'invitato → errore di permesso.
  - `confirm text required` — la logica dell'azione rifiuta un testo diverso da `RESET` (testare una funzione pura `isResetConfirmed(text)` o il core dell'azione).
- [ ] **Step 2:** RED → implementare → GREEN; intera suite, build, lint.
- [ ] **Step 3:** Verifica manuale con il dev server: reset dalla pagina impostazioni con doppia conferma; dopo il reset la dashboard mostra 0 invitati e l'host è ancora dentro.
- [ ] **Step 4:** Commit `feat(host): reset evening`.

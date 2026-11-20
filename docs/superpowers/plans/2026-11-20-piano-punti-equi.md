# Piano a punti equi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Il piano della serata dà a ogni invitato gli stessi punti ottenibili da missioni individuali+specifiche, e a fine serata un bottone "Bilancia punti" accredita le differenze rimaste ai presenti.

**Architecture:** Una funzione pura nuova (`src/lib/plan/points.ts`) calcola il livello comune e sceglie, per ogni invitato, la combinazione di missioni del pool che arriva al livello (subset-sum). `generatePlan` e `addGuestToPlanCore` la usano al posto di `pickIndividualMissions`. Ogni riga `target='user'` del piano salva i punti della missione; il livello si salva in `event_settings`. Una RPC SQL `balance_points(p_apply)` calcola e (se `p_apply`) accredita i bilanciamenti come `bonus_points` con `kind='balance'`.

**Tech Stack:** Next.js (App Router, server actions), TypeScript, Supabase/Postgres (migrazioni SQL), Vitest (`npm test` unit, `npm run test:int` integrazione su Supabase locale).

**Spec:** `docs/superpowers/specs/2026-11-20-piano-punti-equi-design.md`

## Global Constraints

- Le specifiche (`kind='specific'`) e le individuali normali con `audience='only'` sono obbligatorie: escono sempre, mai filtrate dal livello.
- Punti ottenibili di un invitato = somma di `mission_plan.points` delle righe `target='user'`, `status <> 'cancelled'`, `user_id = invitato`. Gruppi, duelli, "a tutti", "a caso", bonus e malus esclusi.
- `base = round(individual_per_player × media dei punti del pool)`; `livello = max(base, max obbligatori)`. Pool = missioni attive `kind='individual'`, `recipients='normal'`, `audience <> 'only'`.
- Mai sopra il livello: se non c'è combinazione esatta, la più vicina **sotto**.
- Spareggio tra combinazioni: 1) `|n. missioni − individual_per_player|` minimo, 2) somma degli usi delle missioni minima, 3) caso.
- Bilancia punti: solo invitati arrivati (`checked_in_at` non nullo), attivi, ruolo guest, non host. Missioni ereditate dal motore contano per chi le ha ricevute. Accredito = `max(0, M − T − bilanciamenti già ricevuti)`. Mai togliere punti.
- Testi UI in italiano. Etichetta storico: "Bilanciamento". Notifica: titolo `BILANCIAMENTO`, testo `+N punti`.
- Migrazione nuova: `supabase/migrations/0040_piano_punti_equi.sql`.
- Mai usare `next start` (carica l'ambiente di produzione); solo `npm run dev`.

## Review Focus

- Pool vuoto o tutte le missioni del pool escluse per un invitato (`except`): l'invitato riceve solo le obbligatorie, niente crash, livello = max obbligatori → test in Task 1.
- Invitato con obbligatori sopra la base: il livello sale e gli altri ricevono più missioni; lui nessuna del pool → test in Task 1.
- Doppio click su "Bilancia punti" / due chiamate concorrenti: nessun accredito doppio → test in Task 3 (`balance twice credits once`).
- Righe del piano create prima di questa modifica (`points` null): non devono rompere né il riepilogo né il bilanciamento → backfill in migrazione, test in Task 3.
- Bilanciamento oltre 1000 punti (vincolo attuale di `bonus_points.points`): deve passare per `kind='balance'` → test in Task 3.

---

### Task 1: Algoritmo livello + combinazione esatta

**Files:**
- Create: `src/lib/plan/points.ts`
- Test: `tests/unit/plan-points.test.ts`

**Interfaces:**
- Consumes: `Rng`, `shuffle` da `@/lib/missions/assign`.
- Produces:
  ```ts
  export type PoolItem = { id: number; points: number };
  export function planLevel(input: {
    poolPoints: number[];          // punti delle missioni del pool
    perPlayer: number;             // individual_per_player
    mandatoryByGuest: number[];    // punti obbligatori per invitato
  }): number;
  export function pickPointsMissions(input: {
    pool: PoolItem[];              // già filtrato per l'invitato (audience)
    target: number;                // livello − obbligatori (≥ 0; se < 0 trattare come 0)
    perPlayer: number;
    usage: Map<number, number>;    // usi correnti, NON mutato
  }, rng: Rng): number[];          // id scelti, somma ≤ target, massima possibile
  ```

- [ ] **Step 1: Scrivere i test che falliscono**

```ts
describe("planLevel", () => {
  it("base = round(perPlayer × average pool points)", () =>
    expect(planLevel({ poolPoints: [10, 20, 30], perPlayer: 3, mandatoryByGuest: [0, 0] })).toBe(60));
  it("rises to the highest mandatory total", () =>
    expect(planLevel({ poolPoints: [10, 20], perPlayer: 2, mandatoryByGuest: [0, 80] })).toBe(80));
  it("empty pool: level = max mandatory (0 if none)", () => {
    expect(planLevel({ poolPoints: [], perPlayer: 3, mandatoryByGuest: [40, 0] })).toBe(40);
    expect(planLevel({ poolPoints: [], perPlayer: 3, mandatoryByGuest: [] })).toBe(0);
  });
});
describe("pickPointsMissions", () => {
  const sum = (ids: number[], pool: PoolItem[]) => ids.reduce((s, id) => s + pool.find((p) => p.id === id)!.points, 0);
  it("hits the target exactly when possible (10+20 beats 20 alone for 30)", ...);   // pool [{1,20},{2,20},{3,10}], target 30 → sum 30
  it("falls back to the closest sum below, never above", ...);                       // pool [{1,20},{2,20}], target 30 → sum 20
  it("target 0 returns []", ...);
  it("prefers the combination whose count is closest to perPlayer", ...);           // pool [{1,30},{2,10},{3,10},{4,10}], target 30, perPlayer 3 → [2,3,4]
  it("among equal counts prefers less used missions", ...);                          // pool [{1,10},{2,10}], target 10, usage {1:5,2:0} → [2]
  it("never repeats a mission", ...);                                                // ids distinct
  it("is deterministic for the same seed", ...);
});
```
Riempire i corpi con le asserzioni scritte nei commenti; usare `mulberry32` come in `tests/unit/plan-generate.test.ts`.

- [ ] **Step 2: Eseguire e verificare che falliscono**

Run: `npm test -- tests/unit/plan-points.test.ts` — Expected: FAIL (modulo inesistente).

- [ ] **Step 3: Implementare in `src/lib/plan/points.ts`**

`planLevel`: `base = poolPoints.length ? Math.round(perPlayer * avg) : 0`; `return Math.max(base, ...mandatoryByGuest, 0)`.

`pickPointsMissions` — programmazione dinamica sparsa sugli stati (somma, n. missioni):
```
items = shuffle(pool, rng)                      // tie-break casuale
states: Map<key(sum,count), { usage: number; ids: number[] }>, partenza (0,0) → {0, []}
per ogni item (punti p, uso u = usage.get(id) ?? 0):
  per ogni stato esistente (snapshot) con sum + p ≤ target:
    nuovo = (sum+p, count+1), usage+u, ids+[id]
    tieni il nuovo solo se lo stato non esiste o ha usage strettamente maggiore
best sum = max sum raggiunta (≤ target)
tra gli stati con quella somma: min |count − perPlayer|, poi min usage (il primo trovato vince i pari)
```
Gli stati sono al più `(target+1) × (pool+1)`: con decine di missioni e punti piccoli è istantaneo.

- [ ] **Step 4: Eseguire i test** — `npm test -- tests/unit/plan-points.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/plan/points.ts tests/unit/plan-points.test.ts
git commit -m "feat(plan): level and exact-points mission picker"
```

### Task 2: `generatePlan` a punti equi

**Files:**
- Modify: `src/lib/plan/generate.ts` (tipi `PlanMission`, `PlanRow`, `PlanOutput`; blocco "Individual, normal recipients" in `generatePlan`)
- Test: `tests/unit/plan-generate.test.ts`

**Interfaces:**
- Consumes: `planLevel`, `pickPointsMissions` (Task 1).
- Produces:
  - `PlanMission` + `points: number`.
  - `PlanRow` + `points?: number` — valorizzato su **tutte** le righe `target: "user"` (pool, `only`, specifiche).
  - `PlanOutput = { teams; rows; level: number }`.

- [ ] **Step 1: Aggiornare l'helper e scrivere i test che falliscono**

Nel helper `mission()` aggiungere `points: 10` di default (con punti tutti uguali il comportamento resta quello di prima: i test esistenti devono continuare a passare). Nuovi test:
```ts
it("gives every guest the same achievable points", ...);
// pool punti [10,20,30,10,30] (media 20), 4 invitati, perPlayer 2 → out.level === 40 e per ogni invitato somma dei points delle sue righe user === 40
it("a guest with specific missions gets fewer pool missions", ...);
// specifica da 40 per g0, pool [10,10,20,20], perPlayer 3 → level = round(3×15)=45; g0 riga specifica + pool somma 0..5 → righe pool di g0 < righe pool di g1
it("specific missions always appear, even above the level", ...);
// specifica da 100 per g0, pool [10], perPlayer 1 → level 100; g0 ha la sua specifica; g1 ha somma ≤ 100
it("user rows carry the mission points", ...);
```

- [ ] **Step 2: `npm test -- tests/unit/plan-generate.test.ts`** → i nuovi FAIL.

- [ ] **Step 3: Implementare**

In `generatePlan`: obbligatori per invitato = punti delle specifiche con `targetUserId` = lui + punti delle individuali `normal`/`only` che lo includono. `level = planLevel({ poolPoints, perPlayer: individualPerPlayer, mandatoryByGuest })`. Poi, invitati in ordine `shuffle(guests, rng)`, con una `usage` condivisa aggiornata dopo ogni invitato: `pickPointsMissions({ pool: pool filtrato con allows(id,[g]), target: level − obbligatori(g), perPlayer, usage }, rng)`. Ogni `userSlot` porta `points` nella riga. Restituire `level`. `pickIndividualMissions` non è più usato qui (resta in `assign.ts`).

- [ ] **Step 4: `npm test`** → PASS (tutta la suite unit).

- [ ] **Step 5: Commit** — `git commit -m "feat(plan): equal achievable points per guest"`

### Task 3: Migrazione + RPC `balance_points`

**Files:**
- Create: `supabase/migrations/0040_piano_punti_equi.sql`
- Test: `tests/integration/balance-points-sql.test.ts`

**Interfaces:**
- Produces (DB):
  - `mission_plan.points int null` — backfill: `update mission_plan mp set points = m.points from missions m where mp.mission_id = m.id and mp.target = 'user'`.
  - `event_settings.plan_points_level int null`.
  - `bonus_points.kind text not null default 'bonus' check (kind in ('bonus','balance'))`; il check sui punti diventa `points >= 1 and (kind = 'balance' or points <= 1000)`.
  - `reset_evening()` ridefinita copiando il corpo di `0028_malus.sql` e aggiungendo `plan_points_level = null` all'update di `event_settings`.
  - `public.balance_points(p_apply boolean) returns table (user_id uuid, points int)`, `security definer`, eseguibile solo da `service_role`. Restituisce i crediti dovuti (solo > 0). Con `p_apply`: prima `select ... from event_settings where id = 1 for update` (serializza i click), poi inserisce una riga `bonus_points (user_id, points, kind='balance')` per credito e chiama `notify_users(array[uid], 'bonus', 'BILANCIAMENTO', '+' || n || ' punti')`.
  - Calcolo: presenti = `profiles` con `role='guest'`, `not is_host`, `disabled_at is null`, `checked_in_at is not null`; `T` = somma `coalesce(mp.points,0)` delle righe `target='user'`, `status <> 'cancelled'`; `M = max(T)` sui presenti; credito = `M − T − somma bonus_points kind='balance' dell'invitato`.

- [ ] **Step 1: Scrivere i test di integrazione che falliscono** (usare `createGuest`, `resetDb`, `admin` da `tests/integration/helpers.ts`; inserire righe `mission_plan` direttamente con `admin`)

```ts
it("credits the gap to present guests below the max", ...);       // A=60, B=53 → B riceve 7, A niente
it("dry run inserts nothing", ...);                                 // p_apply false → bonus_points vuota, ritorna [{B,7}]
it("balance twice credits once", ...);                              // due apply → una sola riga balance per B
it("absent guests are neither credited nor counted for the max", ...); // C non check-in con 100 → M resta 60
it("cancelled rows do not count", ...);
it("inherited rows count for the receiver", ...);                  // riga di un altro con user_id=B → B sale
it("credits above 1000 are allowed for balance", ...);
it("reset_evening clears plan_points_level", ...);
```

- [ ] **Step 2: `npm run db:reset && npm run test:int -- tests/integration/balance-points-sql.test.ts`** → FAIL.
- [ ] **Step 3: Scrivere la migrazione.**
- [ ] **Step 4: `npm run db:reset && npm run test:int -- tests/integration/balance-points-sql.test.ts`** → PASS; poi tutta `npm run test:int` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): plan points, balance_points RPC"`

### Task 4: Generazione e arrivi tardivi salvano punti e livello

**Files:**
- Modify: `src/lib/plan/manage.ts` (`Settings`/`loadSettings`, `MissionRow`/`loadActiveMissions`, `generatePlanCore`, `addGuestToPlanCore`)
- Test: `tests/integration/plan-points.test.ts`

**Interfaces:**
- Consumes: `generatePlan` con `points`/`level` (Task 2), `pickPointsMissions`/`planLevel` (Task 1), colonne Task 3.
- Produces: `mission_plan.points` valorizzato in ogni insert; `event_settings.plan_points_level` scritto da `generatePlanCore` (nello stesso update finale di `plan_generated_at`).

- [ ] **Step 1: Test che falliscono**

```ts
it("generatePlanCore stores the level and points on user rows", ...);
// 3 invitati, missioni individuali da 10/20/30, perPlayer 2 → plan_points_level = 40; ogni invitato somma points = 40
it("a late guest gets pool missions up to the stored level", ...);
// genera, crea un invitato nuovo, addGuestToPlanCore → somma points delle sue righe = plan_points_level
it("a late guest falls back to the computed level when none is stored", ...);
```

- [ ] **Step 2: Eseguire** — `npm run test:int -- tests/integration/plan-points.test.ts` → FAIL.
- [ ] **Step 3: Implementare.** `loadActiveMissions` seleziona `points`. In `addGuestToPlanCore`: livello = `settings.plan_points_level ?? planLevel(...)` (base dal pool, obbligatori di tutti gli invitati eleggibili = punti `only`/specifiche come in Task 2); obbligatori del nuovo = punti delle missioni `only` che lo includono; scelta con `pickPointsMissions` usando l'`usage` già calcolato; ogni riga inserita con `points`.
- [ ] **Step 4: `npm run test:int`** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(plan): store points and level, late guests reach the level"`

### Task 5: Riepilogo "Punti ottenibili" nella pagina del piano

**Files:**
- Modify: `src/lib/plan/manage.ts` (`PlanView`, `loadPlanCore`), `src/components/host/PlanAdmin.tsx`
- Test: `tests/integration/plan-manage.test.ts` (aggiungere un caso)

**Interfaces:**
- Produces: `PlanView.points: { level: number | null; guests: { id: string; label: string; points: number }[] }` — invitati eleggibili, ordinati per etichetta; `points` con le stesse regole di `balance_points` (righe user non cancellate).

- [ ] **Step 1: Test che fallisce** — `it("loadPlanCore reports achievable points per guest", ...)`: dopo una generazione, `view.points.level === plan_points_level` e ogni `guests[i].points` = somma attesa.
- [ ] **Step 2: Eseguire** → FAIL.
- [ ] **Step 3: Implementare** in `loadPlanCore` (il `select("*")` include già `points`) e in `PlanAdmin` una sezione "Punti ottenibili": livello comune e lista invitato → punti. Se non sono tutti uguali, avviso `vv-warn`: "Non tutti hanno gli stessi punti ottenibili." + chi è sotto e di quanto + — se `!locked` — "Aggiungi una missione e rigenera il piano, oppure usa «Bilancia punti» a fine serata."; se `locked` — "A fine serata usa «Bilancia punti» nella pagina Punti."
- [ ] **Step 4: `npm run test:int -- tests/integration/plan-manage.test.ts`** → PASS; controllo visivo con `npm run dev` su `/host/plan`.
- [ ] **Step 5: Commit** — `git commit -m "feat(plan): achievable points summary"`

### Task 6: Bottone "Bilancia punti" e storico

**Files:**
- Create: `src/lib/points/balance.ts`
- Modify: `src/app/host/actions.ts`, `src/app/host/punti/page.tsx`, `src/components/host/PointsAdmin.tsx`, `src/lib/bonus/manage.ts` (`BonusRow` + `kind`), `src/lib/points/history.ts` (`BonusHistoryRow` + `kind: "bonus" | "balance"`)
- Test: `tests/integration/balance-points.test.ts`

**Interfaces:**
- Consumes: RPC `balance_points` (Task 3).
- Produces:
  ```ts
  // src/lib/points/balance.ts
  export type BalanceCredit = { userId: string; label: string; points: number };
  export async function previewBalanceCore(admin: SupabaseClient): Promise<BalanceCredit[]>;  // p_apply=false
  export async function applyBalanceCore(admin: SupabaseClient): Promise<BalanceCredit[]>;    // p_apply=true
  // src/app/host/actions.ts
  export async function previewBalance(): Promise<BalanceCredit[]>;
  export async function applyBalance(): Promise<{ credited: number }>;  // revalidatePath("/host","layout")
  ```

- [ ] **Step 1: Test che falliscono** — `previewBalanceCore` restituisce etichette e punti senza scrivere; `applyBalanceCore` scrive righe `kind='balance'` e `listBonusesCore` le restituisce con `kind: "balance"`.
- [ ] **Step 2: Eseguire** → FAIL.
- [ ] **Step 3: Implementare.** In `PointsAdmin`, solo con fase `finished` (passare `phase` e `leaderboardVisible` dalla page): bottone "Bilancia punti" → chiama `previewBalance`; se vuoto mostra "Tutti hanno già gli stessi punti ottenibili."; altrimenti riepilogo "Nome +N" e conferma (`window.confirm`, come per i bonus). Se `warnSaved` o `leaderboardVisible`, la conferma aggiunge: "La serata è già salvata o la classifica è già visibile: punti e classifica cambieranno." Dopo `applyBalance` messaggio "Bilanciamento accreditato a N invitati.". Nello storico, le righe `kind === "balance"` mostrano "Bilanciamento" al posto di "Bonus".
- [ ] **Step 4: `npm run test:int` e `npm test`** → PASS; controllo visivo con `npm run dev` su `/host/punti` in fase finished.
- [ ] **Step 5: Commit** — `git commit -m "feat(points): Bilancia punti button"`

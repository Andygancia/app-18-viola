# Difficoltà missioni Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** l'host sceglie difficoltà 1–3 per ogni missione; l'invitato la vede come pallini pieni su 3 in lista Missioni, dettaglio e scheda attiva in Home.

**Architecture:** nuova colonna `missions.difficulty`; `upsertMissionCore` la valida e salva; `loadMissions` la espone su `MissionCard.difficulty`; `MissionForm` ha tre radio stilizzati a pallini; un componente guest `DifficultyDots` la mostra.

**Tech Stack:** Next.js 16, React, Supabase (Postgres), Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-20-difficolta-missioni-design.md`

## Global Constraints

- Valori ammessi: interi 1, 2, 3. 1 = facile, 3 = difficile. Default 1 (nuove ed esistenti).
- Vale per tutti i tipi di missione, duelli compresi.
- Non tocca punti, piano, classifica, filtri.
- Browser checks solo con `npm run dev` (mai `next start`: carica il DB di produzione).
- Testo UI in italiano. Etichetta host: "Difficoltà". aria-label guest: `Difficoltà N su 3`.

## Review Focus

- Modifica di una missione esistente senza toccare la difficoltà: il valore salvato non deve tornare a 1 (il form deve inviare sempre il valore corrente) — test in Task 1 (update preserva/aggiorna).
- `difficulty` omesso nell'input di `upsertMissionCore` (chiamanti vecchi/test): default 1 in creazione — test in Task 1.
- Valori fuori range o non interi (0, 4, 2.5): rifiutati con `invalid` — test in Task 1.
- Dopo "Crea" nel popup nuova missione il form si resetta: la difficoltà torna a 1 (radio `defaultChecked`, resettato da `form.reset()`) — verifica in browser Task 2.
- Cambiare solo la difficoltà su una riga esistente deve far comparire "Salva" (il form traccia `onChange`): usare input radio nativi, non bottoni — verifica in browser Task 2.

---

### Task 1: Colonna, salvataggio e caricamento

**Files:**
- Create: `supabase/migrations/0041_mission_difficulty.sql`
- Modify: `src/lib/missions/manage.ts` (MissionInput, validazione, row)
- Modify: `src/lib/missions/load.ts` (select `missions(...)` + `MissionCard`)
- Modify: unit test fixtures che costruiscono `MissionCard` (`tests/unit/mission-progress.test.ts`, `mission-filters.test.ts`, `seen-alarms.test.ts`, `find-mission.test.ts`, `mission-detail.test.ts`, `active-missions.test.ts`): aggiungere `difficulty: 1`
- Test: `tests/integration/missions.test.ts`, `tests/integration/load-missions.test.ts`

**Interfaces:**
- Produces: `MissionInput.difficulty?: number` (omesso = 1 in creazione; in update omesso = non toccare la colonna). `MissionCard.difficulty: number` (1–3).

- [ ] **Step 1: Migration** — `alter table public.missions add column difficulty smallint not null default 1 check (difficulty between 1 and 3);` Applica in locale: `npx supabase migration up` (Supabase locale deve essere avviato).

- [ ] **Step 2: Failing tests** in `tests/integration/missions.test.ts`, nuovo `it("saves difficulty, defaults to 1 and rejects out of range")` usando lo stesso `base` del test requires_text:
  - `upsertMissionCore(admin, base)` → riga con `difficulty === 1`.
  - `upsertMissionCore(admin, { ...base, difficulty: 3 })` → `difficulty === 3`.
  - update di quella missione con `{ ...base, id, difficulty: 2 }` → `difficulty === 2`; poi update con `{ ...base, id }` (senza difficulty) → resta `2`.
  - `difficulty: 0`, `4`, `2.5` → `{ ok: false, error: "invalid" }`.
  
  In `tests/integration/load-missions.test.ts`, nuovo `it("exposes difficulty on mission cards")` sul modello del test `requiresText`: missione inserita con `difficulty: 3` → card `.difficulty === 3`; un'altra senza → `1`.

- [ ] **Step 3: Run** `npm run test:int -- missions load-missions` → FAIL.

- [ ] **Step 4: Implement** — in `manage.ts` validare `difficulty` se presente (intero 1–3), aggiungerlo a `row` solo se presente in update, sempre (default 1) in creazione. In `load.ts` aggiungere `difficulty` alla select embed `missions(...)`, al tipo del record e alla card.

- [ ] **Step 5: Run** `npm run test:int -- missions load-missions` → PASS; `npm test` e `npx tsc --noEmit` → verdi (fixture aggiornate).

- [ ] **Step 6: Commit** `feat: mission difficulty column, save and load`

### Task 2: Selettore difficoltà nella dashboard host

**Files:**
- Modify: `src/components/host/MissionForm.tsx` (tipo prop `mission` + `difficulty: number`, input, `onSubmit` invia `difficulty: Number(fd.get("difficulty") ?? 1)`)
- Modify: `src/components/host/NewMissionDialog.tsx` (`difficulty: 1` nella missione vuota)
- Modify: `src/app/host/missions/page.tsx` (select + mapping `difficulty`)
- Modify (se serve stile): `src/app/globals.css`

**Interfaces:**
- Consumes: `MissionInput.difficulty` (Task 1).

- [ ] **Step 1: Implement** — accanto a "Punti" un `<fieldset>` con legenda "Difficoltà" e tre `<input type="radio" name="difficulty" value="1|2|3" defaultChecked={mission.difficulty === n}>` resi come pallini: il radio scelto e quelli di valore inferiore appaiono pieni (es. `peer`/CSS `:has(:checked)` o stato locale per il riempimento; i radio restano nativi così `onChange` del form segna "Salva" e `form.reset()` torna al default). Ogni radio ha `aria-label` `Difficoltà N su 3`. Colori dai token hv del tema scuro host.

- [ ] **Step 2: Verify** `npx tsc --noEmit`, `npm run lint`, `npm test` → verdi.

- [ ] **Step 3: Browser check** (`npm run dev`, host locale): crea missione con difficoltà 3 → riga mostra 3 alla riapertura; su riga esistente cambiare solo la difficoltà fa comparire "Salva" e il valore persiste dopo reload; dopo Crea il popup torna a 1.

- [ ] **Step 4: Commit** `feat: difficulty picker in mission form`

### Task 3: Pallini lato invitato

**Files:**
- Create: `src/components/vv/DifficultyDots.tsx` — `export function DifficultyDots({ level, size }: { level: number; size?: number }): JSX.Element`
- Modify: `src/components/vv/MissionListVV.tsx:113` (accanto a `+N PT`)
- Modify: `src/components/vv/ActiveMissionCard.tsx:63` (accanto a `+N PT`)
- Modify: `src/components/vv/MissionDetail.tsx:165` (riga RICOMPENSA o subito sotto)

**Interfaces:**
- Consumes: `MissionCard.difficulty` (Task 1).

- [ ] **Step 1: Implement `DifficultyDots`** — `<span role="img" aria-label={`Difficoltà ${level} su 3`}>` con 3 pallini tondi (default ~6px, gap ~3px): i primi `level` pieni `bg-vv-lilac`, gli altri solo bordo `border-vv-lilac/60`; `level` fuori 1–3 viene limitato a 1–3.

- [ ] **Step 2: Usarlo** nei tre punti, allineato verticalmente al testo punti.

- [ ] **Step 3: Verify** `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build` → verdi.

- [ ] **Step 4: Browser check** (`npm run dev`, invitato locale con missioni attive di difficoltà 1 e 3, viewport mobile): pallini corretti in lista Missioni, dettaglio, Home; nessun overflow orizzontale a 375px.

- [ ] **Step 5: Commit** `feat: difficulty dots in guest missions`

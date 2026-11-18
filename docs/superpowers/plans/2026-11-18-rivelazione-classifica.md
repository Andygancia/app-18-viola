# Rivelazione classifica dall'ultimo al primo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Classifica svelata dall'ultimo al primo: sul proiettore con Invio/Backspace, sui telefoni in automatico (più lenta sui primi 5).

**Architecture:** Logica pura in `src/lib/vv/reveal-order.ts` (chi è visibile, tempi, colonne). `Podium` riceve `revealed` (quante posizioni sono svelate dal fondo) al posto di `animate`, con una variante `layout="projector"` a due colonne. Due "motori" client: `GuestLeaderboard` (intro + timer) e `ProjectorReveal` (tastiera). Entrambi congelano le righe finché la rivelazione non è completa.

**Tech Stack:** Next.js 16 (App Router), React, Tailwind v4, Vitest (ambiente `node`, solo logica pura).

**Spec:** `docs/superpowers/specs/2026-11-18-rivelazione-classifica-design.md`

## Global Constraints

- Nessuna migrazione, nessun cambiamento a `LeaderboardView` (pagina host chiara).
- Animazioni solo con varianti `motion-safe:` (rispettano `data-motion` / "Animazioni ridotte").
- Animazioni ridotte (`isMotionReduced()` da `src/lib/vv/motion.ts`) → telefono mostra tutto subito.
- Tempi telefono (ms prima di svelare ogni posizione): posizioni ≥6 → 600; 5° → 1200; 4° → 1500; 3° → 2000; 2° → 2000; 1° → 2500.
- Proiettore: Invio = +1, Backspace = −1 (min 0, max N), nessun timer. Scritta "Invio ▸ prossimo" finché non è completa.
- Proiettore Full HD 1920×1080 senza scroll; lista 4–N su due colonne (sinistra: prima metà arrotondata per eccesso).
- Posti nascosti occupano già il loro spazio (`invisible`), nessun salto di layout.
- Copy in italiano; `npm test` e `npm run lint` verdi.

## Review Focus

- Meno di 4 invitati (nessuna lista) o meno di 3 (posti del podio vuoti): la rivelazione conta solo le righe presenti e finisce sul 1°. → test in Task 1.
- AutoRefresh a metà rivelazione con righe diverse (nuovo invitato, punti cambiati): le righe restano quelle iniziali finché `revealed < count`. → test di `frozenRows` in Task 1.
- Invio con il link "Esci" a fuoco sul proiettore: non deve navigare, deve solo avanzare (`preventDefault`). → Task 4, verifica manuale.
- Tasto tenuto premuto (auto-repeat) o Backspace oltre lo zero / Invio oltre la fine: valori bloccati tra 0 e N. → test di `stepRevealed` in Task 1.
- Telefono già "sbloccato" in passato o animazioni ridotte: tutto visibile subito, niente timer. → Task 3, verifica manuale.

---

### Task 1: Logica della rivelazione

**Files:**
- Create: `src/lib/vv/reveal-order.ts`
- Test: `tests/unit/reveal-order.test.ts`

**Interfaces:**
- Produces:
  - `isRevealed(position: number, revealed: number, count: number): boolean` — position è 1-based (1 = vincitore); true se `position > count - revealed`.
  - `stepRevealed(revealed: number, count: number, dir: 1 | -1): number` — clamp in `[0, count]`.
  - `revealDelayMs(position: number): number` — tempi dei Global Constraints.
  - `splitColumns<T>(rest: T[]): [T[], T[]]` — sinistra `ceil(n/2)`, destra il resto.
  - `frozenRows<T>(frozen: T[], latest: T[], revealed: number): T[]` — `frozen` finché `revealed < frozen.length`, poi `latest`.

- [ ] **Step 1: Test che falliscono** (`tests/unit/reveal-order.test.ts`)
  - `isRevealed`: con count 20 e revealed 0 nessuna posizione; revealed 1 → solo la 20; revealed 17 → 4..20 sì, 3 no; revealed 20 → anche 1. Con count 2, revealed 1 → posizione 2 sì, 1 no.
  - `stepRevealed(0,20,-1) === 0`, `stepRevealed(20,20,1) === 20`, `stepRevealed(5,20,1) === 6`, `stepRevealed(5,20,-1) === 4`, `stepRevealed(0,0,1) === 0`.
  - `revealDelayMs`: 20→600, 6→600, 5→1200, 4→1500, 3→2000, 2→2000, 1→2500.
  - `splitColumns`: 17 elementi → 9 + 8 (sinistra parte dal primo); 1 → [1], []; 0 → [], [].
  - `frozenRows(a, b, 3)` con `a.length === 5` → `a`; `frozenRows(a, b, 5)` → `b`.
- [ ] **Step 2:** `npx vitest run tests/unit/reveal-order.test.ts` → FAIL (modulo mancante).
- [ ] **Step 3:** Implementare le cinque funzioni in `src/lib/vv/reveal-order.ts`.
- [ ] **Step 4:** Stesso comando → PASS.
- [ ] **Step 5:** Commit `feat(leaderboard): reveal order helpers`.

### Task 2: `Podium` guidato da `revealed` + layout proiettore

**Files:**
- Modify: `src/components/vv/Podium.tsx`
- Modify: `tests/unit/podium-order.test.ts` solo se `podiumSlots` cambia (non dovrebbe).

**Interfaces:**
- Consumes: `isRevealed`, `splitColumns` (Task 1).
- Produces: `Podium({ rows, currentUserId?, size?: "normal" | "large", layout?: "stack" | "projector", revealed?: number })`.
  - `revealed` undefined = tutto visibile senza animazione (rimuovere la prop `animate`, `DELAY_MS`, `SEQUENCE_MS`, lo stato `playing`).
  - Ogni posto (podio e righe) ha `data-testid` attuale (`podium-1..3`) e le righe `data-testid="rank-<n>"`, più `data-revealed="true|false"`.
  - Posto non svelato: classe `invisible` (occupa spazio). Posto svelato con `revealed` definito: classe `motion-safe:animate-[vv-podium-rise_500ms_ease-out_both]`; il 1° anche un bagliore più forte (es. `shadow-[0_0_40px_rgb(168_85_247/0.8)]` sulla barra e sull'avatar).
  - `layout="projector"` (usato con `size="large"`): podio meno alto (barre ~ `h-[200px]/h-[140px]/h-[110px]`, avatar `xl` per tutti) e lista `rest` in griglia a due colonne (`grid grid-cols-2 gap-x-8`) con `splitColumns`, righe compatte (~`py-2 text-2xl`, avatar `md`) in modo che 20 invitati stiano in 1080p con l'intestazione. I numeri delle righe restano le posizioni reali (4..12 sinistra, 13..N destra), `<ol start>` corretto per ogni colonna.
- [ ] **Step 1:** Applicare le modifiche sopra; aggiornare il commento del componente.
- [ ] **Step 2:** `npx tsc --noEmit` → solo errori nei due chiamanti che passano ancora `animate` (sistemati nei Task 3 e 4); nel frattempo togliere `animate` dai due chiamanti così la build resta verde.
- [ ] **Step 3:** `npm test && npm run lint` → PASS.
- [ ] **Step 4:** Commit `feat(leaderboard): podium shows only revealed places, projector two-column layout`.

### Task 3: Telefoni — rivelazione automatica

**Files:**
- Create: `src/components/vv/GuestLeaderboard.tsx` (client)
- Modify: `src/components/vv/LeaderboardReveal.tsx`
- Modify: `src/app/(guest)/leaderboard/page.tsx`

**Interfaces:**
- Consumes: `Podium` (Task 2), `revealDelayMs`, `stepRevealed`, `frozenRows` (Task 1), `hasRevealed`/`markRevealed`, `isMotionReduced` (`src/lib/vv/motion.ts`).
- Produces: `GuestLeaderboard({ rows: LeaderboardRow[]; currentUserId?: string })`.

- [ ] **Step 1:** `LeaderboardReveal` diventa `LeaderboardReveal({ children: (fresh: boolean) => ReactNode })`: `fresh` è true solo nel montaggio in cui è stata mostrata l'intro (dopo che l'intro si chiude). Comportamento dell'intro invariato.
- [ ] **Step 2:** `GuestLeaderboard`: dentro `LeaderboardReveal`; se `fresh` e non `isMotionReduced()`, parte da `revealed = 0` e con `setTimeout(revealDelayMs(count - revealed), …)` avanza di 1 fino a `count`; altrimenti `revealed = undefined` (tutto subito). Righe passate a `Podium` = `frozenRows(snapshot iniziale, rows, revealed ?? count)`.
  - Ogni nuova posizione svelata: `scrollIntoView({ block: "center", behavior: "smooth" })` sull'elemento `[data-testid="rank-<pos>"]` o `podium-<pos>`; il 1° porta la pagina in cima (`window.scrollTo({ top: 0, behavior: "smooth" })`).
  - Un tocco ovunque (`pointerdown` su `window`) durante la rivelazione porta `revealed = count`.
- [ ] **Step 3:** La pagina guest usa `<GuestLeaderboard rows={withUrls} currentUserId={user?.id} />` al posto di `LeaderboardReveal` + `Podium`.
- [ ] **Step 4:** `npm test && npm run lint && npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit `feat(guest): leaderboard revealed from last to first`.

### Task 4: Proiettore — Invio/Backspace

**Files:**
- Create: `src/components/vv/ProjectorReveal.tsx` (client)
- Modify: `src/app/host/leaderboard/page.tsx`

**Interfaces:**
- Consumes: `Podium` (Task 2), `stepRevealed`, `frozenRows` (Task 1).
- Produces: `ProjectorReveal({ rows: LeaderboardRow[] })`.

- [ ] **Step 1:** `ProjectorReveal`: stato `revealed = 0`, snapshot delle righe al mount; listener `keydown` su `window`: `Enter` → `stepRevealed(+1)`, `Backspace` → `stepRevealed(-1)`, entrambi con `preventDefault()` (il link "Esci" a fuoco non deve navigare); ignorare se il target è un campo di testo. Renderizza `<Podium rows={frozenRows(snapshot, rows, revealed)} size="large" layout="projector" revealed={revealed} />` e, finché `revealed < count`, in basso a destra `<p>Invio ▸ prossimo</p>` piccola (`text-vv-text2 font-vv-mono text-base`, `aria-hidden`).
- [ ] **Step 2:** La pagina `?proiettore=1` usa `<ProjectorReveal rows={rows} />`; ridurre il margine sotto l'intestazione (`mb-6`) e lasciare `AutoRefresh`.
- [ ] **Step 3:** `npm test && npm run lint && npx tsc --noEmit` → PASS.
- [ ] **Step 4:** Commit `feat(host): projector leaderboard revealed with Enter/Backspace`.

### Task 5: Verifica nel browser (sessione principale)

- [ ] Dev server locale (`npm run dev`, mai `next start`), dati di prova con ≥ 15 invitati locali con punti diversi.
- [ ] Proiettore a 1920×1080: niente scroll, all'inizio posti vuoti, Invio svela 20→1, Backspace torna indietro, Invio con "Esci" a fuoco non esce, scritta sparisce alla fine.
- [ ] Telefono 375×812: dopo l'intro le righe compaiono dal basso con i tempi giusti, la pagina segue, tocco salta alla fine, seconda apertura tutto subito, "Animazioni ridotte" tutto subito.

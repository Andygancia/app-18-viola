# Malus OK + priorità — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pop-up MALUS con tasto OK (chiude) e "Contesta" secondario; i malus non visti compaiono all'apertura dell'app e precedono allarme missione, bonus e toast.

**Architecture:** Store "visto" in localStorage generalizzato da `seen-alarms`; il layout guest passa le notifiche malus iniziali a `NotificationListener`, che le mette in coda; un piccolo store client (`malus-gate`) dice a `MissionAlarm` di aspettare finché c'è un malus in coda; i toast vengono trattenuti nello stesso periodo.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind, Supabase, Vitest (node env, solo logica).

**Spec:** `docs/superpowers/specs/2026-11-18-malus-ok-priorita-design.md`

## Global Constraints
- Nessuna migrazione DB, nessun cambio alla logica di contestazione.
- Testi UI in italiano: tasto principale `OK`, secondario `Contesta`.
- localStorage: ogni accesso in try/catch, con copia in memoria di sessione (come `seen-alarms`).
- Chiave storage malus: `vv18-seen-malus`, cap 200 id.
- Non usare `next start` (carica env di produzione); solo `npm run dev`.

## Review Focus
- Stesso malus arriva sia dal caricamento iniziale sia dal realtime → compare una sola volta (dedupe per id).
- Storage bloccato (privato) → il malus compare al massimo una volta per sessione, nessun crash.
- Malus e allarme missione insieme all'apertura → prima malus; dopo OK compare l'allarme.
- Più malus non visti → uno alla volta, dal più vecchio al più nuovo.
- Toast arrivati mentre il pop-up malus è aperto → mostrati dopo OK, non persi.

---

### Task 1: Store "visto" generico + logica coda malus + gate

**Files:**
- Create: `src/lib/vv/seen-store.ts`, `src/lib/vv/seen-malus.ts`, `src/lib/vv/malus-gate.ts`
- Modify: `src/lib/vv/seen-alarms.ts` (usa `createSeenStore`, API pubblica invariata)
- Test: `tests/unit/seen-malus.test.ts`, `tests/unit/malus-gate.test.ts` (esistente `tests/unit/seen-alarms.test.ts` deve restare verde)

**Interfaces:**
- Produces:
  - `createSeenStore(key: string, cap?: number): { read(): Set<number>; mark(ids: number[]): void }` — stessa logica attuale di `readSeen/markSeen` (memoria + localStorage, cap 200, mai throw).
  - `readSeenMalus(): Set<number>`, `markSeenMalus(ids: number[]): void` (chiave `vv18-seen-malus`).
  - `type MalusItem = { id: number; points: number; title: string }` (spostato qui da NotificationListener).
  - `unseenMalus(notifs: { id: number; kind: string | null; body: string; created_at: string }[], seen: Set<number>): MalusItem[]` — solo `kind === "malus"` con `parseMalusNotice` valido, non in `seen`, ordinati per `created_at` crescente.
  - `malus-gate.ts`: `setMalusPending(v: boolean): void`, `getMalusPending(): boolean`, `subscribeMalusPending(cb: () => void): () => void` (forma adatta a `useSyncExternalStore`; notifica solo su cambio valore).

- [ ] **Step 1: Write failing tests**
  - `seen-malus.test.ts` (stesso stile di `seen-alarms.test.ts`, `vi.resetModules` + `memoryStorage` stub su `globalThis.localStorage`):
    - `markSeenMalus([5])` poi `readSeenMalus()` contiene 5 e storage `vv18-seen-malus` = `"[5]"`.
    - con storage che lancia: `markSeenMalus([5])` non lancia e `readSeenMalus().has(5)` è true.
    - `unseenMalus` con notifiche `[{id:2,kind:"malus",body:"-5 punti · Telefono",created_at:T2},{id:1,kind:"malus",body:"-3 punti · Ritardo",created_at:T1},{id:3,kind:"bonus",body:"+5 punti",...},{id:4,kind:"malus",body:"testo strano",...}]`, seen `{}` → `[{id:1,points:3,title:"Ritardo"},{id:2,points:5,title:"Telefono"}]`; con seen `{1}` → solo id 2.
  - `malus-gate.test.ts`: default `false`; `setMalusPending(true)` chiama il subscriber una volta e `getMalusPending()` è true; un secondo `setMalusPending(true)` non lo richiama; dopo unsubscribe non viene più chiamato.
- [ ] **Step 2:** `npx vitest run tests/unit/seen-malus.test.ts tests/unit/malus-gate.test.ts` → FAIL (moduli mancanti).
- [ ] **Step 3:** Implementare i tre moduli; riscrivere `seen-alarms.ts` sopra `createSeenStore("vv18-seen-alarms")`.
- [ ] **Step 4:** `npm test` → tutto PASS (incluso `seen-alarms.test.ts`).
- [ ] **Step 5:** Commit `feat(malus): seen store and priority gate for malus pop-up`.

### Task 2: Pop-up e lista — OK principale, Contesta secondario

**Files:**
- Modify: `src/app/globals.css` (nuova classe `.vv-btn-quiet` accanto a `.vv-btn`), `src/components/vv/MalusOverlay.tsx`, `src/components/guest/MalusList.tsx`

**Interfaces:**
- Produces: `MalusOverlay({ points, title, onDone })` — firma invariata. `onDone` chiamato da OK, Contesta (dopo `router.push("/malus")`) ed Escape.

- [ ] **Step 1:** `.vv-btn-quiet`: stessa altezza minima/tipografia di `.vv-btn` ma sfondo trasparente, nessuna ombra, testo `var(--vv-text2)` sottolineato o con bordo sottile `rgb(168 85 247 / 0.35)`; focus-visible e disabled come `.vv-btn`.
- [ ] **Step 2:** `MalusOverlay`: rimuovere `MALUS_OVERLAY_MS` e il timeout (verificare con grep che nessun altro file lo importi); sotto il testo, colonna `w-full max-w-xs` con `OK` (`vv-btn w-full`, autofocus) e sotto `Contesta` (`vv-btn-quiet w-full`). Aggiornare il commento del componente.
- [ ] **Step 3:** `MalusList`: tasto Contesta da `vv-btn w-full` a `vv-btn-quiet w-full`.
- [ ] **Step 4:** `npm run lint` e `npx tsc --noEmit` → nessun errore.
- [ ] **Step 5:** Commit `feat(malus): OK button, quieter Contesta`.

### Task 3: Coda all'apertura e precedenza

**Files:**
- Modify: `src/app/(guest)/layout.tsx`, `src/components/guest/NotificationListener.tsx`, `src/components/vv/MissionAlarm.tsx`

**Interfaces:**
- Consumes: Task 1 (`readSeenMalus`, `markSeenMalus`, `unseenMalus`, `MalusItem`, `setMalusPending`, `getMalusPending`, `subscribeMalusPending`), Task 2 (`MalusOverlay`).
- Produces: `NotificationListener({ initialNotifications }: { initialNotifications: { id: number; kind: string | null; body: string; created_at: string }[] })`.

- [ ] **Step 1:** Layout: nuova query separata in parallelo alle altre (non filtrare le 20 del bell, un malus può uscire dal limite): `notifications` `select("id, kind, body, created_at")` `.eq("kind", "malus")` newest first `.limit(20)`; passare `initialNotifications={malusNotifRes.data ?? []}` a `NotificationListener`.
- [ ] **Step 2:** `NotificationListener`:
  - effect con dipendenza `initialNotifications` (non solo mount: una PWA che torna dal background non rimonta; il rejoin fa `router.refresh()` e arriva un nuovo prop): accodare `unseenMalus(initialNotifications, readSeenMalus())` con `enqueueBonus` (dedupe con realtime e con i già mostrati).
  - `setMalusPending(true)` **sincrono** in ogni punto in cui si accoda (effect iniziale e handler realtime), non in un effect separato: NotificationListener è renderizzato prima di MissionAlarm, quindi il suo effect gira prima e l'allarme non fa in tempo ad aprirsi/suonare.
  - `popMalus`: oltre a `seenMalus.current.add`, chiamare `markSeenMalus([id])`; se la coda resta vuota `setMalusPending(false)`. Al unmount `setMalusPending(false)`.
  - toast: se arrivano mentre c'è un malus in coda, metterli in uno stato `heldToasts`; quando la coda malus si svuota spostarli in `toasts` e far partire allora il timer di 5 s (suono `notify` all'arrivo resta com'è).
- [ ] **Step 3:** `MissionAlarm`: `const malusPending = useSyncExternalStore(subscribeMalusPending, getMalusPending, () => false)`. Il gate blocca solo l'**apertura**: `open = shown.length > 0 && (!malusPending || ref.current?.open)` (o equivalente con uno stato). Mai chiamare `dialog.close()` per colpa del gate: `onClose={dismiss}` segnerebbe le missioni come viste. Se un malus arriva con l'allarme già aperto, il `showModal()` di MalusOverlay si impila sopra. Dopo OK sul malus l'allarme si apre.
- [ ] **Step 4:** `npm test`, `npm run lint`, `npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit `feat(malus): unseen malus on app open, ahead of other alerts`.

### Task 4: Verifica nel browser (controller)
- `npm run dev` via preview; con un ospite di test locale: creare un malus ad app chiusa, aprire l'app → pop-up malus con OK/Contesta, nessuna chiusura dopo 4 s; OK → chiude e ricaricando non ricompare; con un allarme missione pendente, il malus viene prima. Screenshot come prova.

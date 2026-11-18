# Nota contestazione malus — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chi contesta un malus può aggiungere una nota facoltativa che solo l'host vede.

**Architecture:** Nuova colonna `malus_reports.contest_note` e parametro facoltativo `p_note` su `contest_malus`; il core/server action la inoltrano; la lista guest apre un piccolo form; le viste host la mostrano.

**Tech Stack:** Next.js 16, React 19, Supabase (Postgres, RPC security definer), Vitest (unit node + integration su Supabase locale).

**Spec:** `docs/superpowers/specs/2026-11-18-malus-nota-contestazione-design.md`

## Global Constraints
- Nota: facoltativa, max 200 caratteri, spazi rimossi; vuota → `null`.
- Testi UI esatti: placeholder `Perché lo contesti? (facoltativo)`, tasto `Invia contestazione`, link `Annulla`, host `Nota della contestazione: `.
- La nota non deve mai essere esposta a invitati (né `my_malus` né altro RPC guest).
- Le regole esistenti di `contest_malus` (solo bersaglio, solo fase missioni, solo se `active`) restano identiche.
- Non usare `next start`.

## Review Focus
- Nota di 201 caratteri → errore DB; il form ha `maxLength={200}` quindi non ci arriva.
- Nota solo spazi → salvata come `null`.
- Chiamata senza nota (vecchio client in cache) → funziona (default null).
- "Annulla" chiude il form senza contestare.
- Il segnalante non può leggere la nota (nessun accesso diretto a `malus_reports`).

---

### Task 1: Migrazione + core + action

**Files:**
- Create: `supabase/migrations/0030_malus_contest_note.sql`
- Modify: `src/lib/malus/manage.ts` (`contestMalusCore`, `MalusReportRow`, `listMalusReportsCore` select/map), `src/app/(guest)/malus/actions.ts` (`contestMalus`)
- Test: `tests/integration/malus-sql.test.ts`, `tests/integration/malus.test.ts`

**Interfaces:**
- Produces:
  - SQL `public.contest_malus(p_report bigint, p_note text default null)` — old 1-arg version dropped; grants as before (revoke public, anon; grant authenticated).
  - `contestMalusCore(client, reportId: number, note?: string): Promise<{ error: MalusError | null }>` — passes `p_note: cleanNote(note)`.
  - `MalusReportRow.contest_note: string | null`.
  - Server action `contestMalus(reportId: number, note?: string): Promise<{ error: string | null }>`.

- [ ] **Step 1: failing tests**
  - `malus-sql.test.ts`: `contest stores the trimmed note; blank note is null` — bruno contests with `p_note: "  ero in bagno  "` → row `contest_note === "ero in bagno"`; a second report contested with `p_note: "   "` → `contest_note === null`; a third with no `p_note` → works, `null`.
  - `malus-sql.test.ts`: `contest note over 200 chars is rejected` → `"x".repeat(201)` gives an error, status stays `active`.
  - `malus.test.ts`: `listMalusReportsCore exposes contest_note` after `contestMalusCore(bruno.client, id, "nota")`.
- [ ] **Step 2:** `npm run test:int -- tests/integration/malus-sql.test.ts tests/integration/malus.test.ts` → FAIL. (Apply the migration locally first with `npx supabase migration up` — or `npm run db:reset` — so the DB has it.)
- [ ] **Step 3:** Write migration (`drop function public.contest_malus(bigint);` then create the 2-arg version, same body plus `contest_note = nullif(btrim(p_note), '')`), update core, row type/select/map, action.
- [ ] **Step 4:** Tests PASS; `npm test`, `npx tsc --noEmit`, `npm run lint` clean.
- [ ] **Step 5:** Commit `feat(malus): optional note when contesting`.

### Task 2: Form guest + vista host

**Files:**
- Modify: `src/components/guest/MalusList.tsx` (Row), `src/app/host/malus/page.tsx` + `src/components/host/MalusAdmin.tsx` (prop `contestNote`), `src/components/host/guest-detail/Sections.tsx` (malus line), `src/lib/guests/detail.ts` only if its malus rows need the field passed through.

**Interfaces:**
- Consumes: Task 1 `contestMalus(reportId, note?)`, `MalusReportRow.contest_note`.

- [ ] **Step 1:** MalusList Row: the small lilac "Contesta" link toggles an inline form (state `open`): `<textarea maxLength={200} rows={2} placeholder="Perché lo contesti? (facoltativo)" class="vv-input">`, then a row with `Invia contestazione` (`vv-btn`, disabled while pending) and `Annulla` (same small lilac style as the link; closes and clears the text). Invia calls `contestMalus(m.id, text)`; existing success/error messages unchanged.
- [ ] **Step 2:** Host: where a report is shown (MalusAdmin row, guest-detail Sections malus line), when `contest_note` is set show `Nota della contestazione: <note>` on its own line, `break-words`, same muted style as the existing note.
- [ ] **Step 3:** `npm test`, `npx tsc --noEmit`, `npm run lint` clean.
- [ ] **Step 4:** Commit `feat(malus): contest note form and host view`.

### Task 3 (controller): browser check on local dev with a test guest in missions phase, then publish (migration first) only on user OK.

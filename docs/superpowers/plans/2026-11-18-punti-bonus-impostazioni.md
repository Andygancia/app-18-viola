# Punti bonus nelle Impostazioni Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Host-editable "Punti bonus" text shown in a guest Impostazioni sub-screen with a back arrow.

**Architecture:** New column `event_settings.bonus_points_text`; host edits it via a server action from /host/info; guest SettingsSheet gets a `"bonus"` view that reads it with the browser Supabase client.

**Tech Stack:** Next.js 16, Supabase (Postgres + RLS), Tailwind, vitest.

**Spec:** `docs/superpowers/specs/2026-11-18-punti-bonus-impostazioni-design.md`

## Global Constraints
- Copy in Italian: row label "Punti bonus", sheet title "PUNTI BONUS", back button "‹ Indietro", empty text "Nessuna informazione per ora.", host card title "Testo Punti bonus".
- Max length 4000 chars (DB check + action trim).
- Reset serata must NOT clear the text.

## Review Focus
- Guest (non-host) tries to update the text → RLS refuses (test in Task 1).
- Text with line breaks → shown with line breaks (`whitespace-pre-line`).
- Empty text → placeholder shown, not a blank screen.
- Load error / slow network → "Non è stato possibile caricare il testo." instead of spinning forever.
- Reset serata leaves the text intact (test in Task 1).

---

### Task 1: Migration + server action

**Files:**
- Create: `supabase/migrations/0031_bonus_points_text.sql`
- Modify: `src/app/host/actions.ts` (after `deleteInfoSection`)
- Test: `tests/integration/bonus-points-text.test.ts`

**Interfaces:**
- Produces: column `event_settings.bonus_points_text text not null default ''` with `check (char_length(bonus_points_text) <= 4000)`; `export async function updateBonusPointsText(text: string): Promise<void>` (requireHostForAction, trims, update id=1, revalidatePath("/host/info")).

- [ ] Test: `guest can read bonus_points_text` (default `''`), `guest cannot update it` (row unchanged after guest update), `reset_evening keeps it` (admin sets "x", call reset rpc as used in reset.test.ts, still "x").
- [ ] Run `npm run test:int -- bonus-points-text` → FAIL (column missing).
- [ ] Write migration; `supabase db reset` locally (or `supabase migration up`).
- [ ] Run test → PASS. Add action. Commit.

### Task 2: Host Info card

**Files:**
- Create: `src/components/host/BonusPointsTextForm.tsx` (client; props `{ text: string }`; textarea name `text`, maxLength 4000, rows 5; Salva; "Salvato"/error like InfoSectionForm)
- Modify: `src/app/host/info/page.tsx` (select `bonus_points_text` from event_settings id=1, render card above sections)

- [ ] Implement, `npx tsc --noEmit` + `npm run lint` clean. Commit.

### Task 3: Guest sub-screen

**Files:**
- Modify: `src/components/vv/SettingsSheet.tsx`

- [ ] `view` becomes `"menu" | "profile" | "bonus"`; LinkRow "Punti bonus" (Glyph "★") after Foto profilo; back button shown for any non-menu view; title "PUNTI BONUS" visible in bonus view.
- [ ] `BonusPointsView`: on mount `createClient()` from `@/lib/supabase/browser`, select `bonus_points_text` eq id 1 single; states loading ("Caricamento..."), error, empty placeholder, text in `<p className="whitespace-pre-line">`.
- [ ] tsc + lint clean; verify in browser (open sheet → Punti bonus → text → ‹ Indietro → menu). Commit.

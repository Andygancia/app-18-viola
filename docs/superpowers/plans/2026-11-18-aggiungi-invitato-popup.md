# Aggiungi invitato/accesso da popup — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the always-visible "Aggiungi invitato" form on `/host/guests` with a + button in the header of each table (Invitati, Accessi) that opens a popup pre-set to that role.

**Architecture:** `AddGuestForm` in `src/components/host/GuestAdmin.tsx` becomes `AddGuestButton({ role, initialPin })`: a client component rendering a round + button and, when open, a modal dialog (same pattern as `src/components/host/ResetEvening.tsx`). The page puts one in the "Azioni" `<th>` of each table and always renders the Accessi section.

**Tech Stack:** Next.js App Router, React client components, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-18-aggiungi-invitato-popup-design.md`

## Global Constraints

- UI copy in Italian, exactly: popup titles "Aggiungi invitato" / "Aggiungi accesso"; buttons "Nuovo PIN", "Annulla", "Aggiungi"; empty Accessi row "Nessun accesso".
- No "Tipo" select anywhere; role comes from the prop.
- No new dependencies.
- Never run `next start` (loads prod env); use `npm run dev` only.

## Review Focus

- Error from `createGuest` (duplicate name/PIN): popup stays open, shows `GUEST_MESSAGES[error]`, fields kept.
- Reopening after cancel: name cleared, error cleared, fresh PIN from `suggestPin()`.
- Esc and click on the dark backdrop close the popup; click inside the card does not.
- Accessi section renders with 0 access users (title "Accessi (0)", one row "Nessun accesso" spanning 3 columns).
- Clicking + must not trigger row navigation (it is in `<thead>`, not a `ClickableRow`) — confirm.

---

### Task 1: AddGuestButton popup + page wiring

**Files:**
- Modify: `src/components/host/GuestAdmin.tsx:28-96` (replace `AddGuestForm`)
- Modify: `src/app/host/guests/page.tsx`

**Interfaces:**
- Produces: `export function AddGuestButton({ role, initialPin }: { role: GuestRole; initialPin: string })`
- Consumes: existing `createGuest({ name, pin, role })`, `suggestPin()`, `GUEST_MESSAGES`, `useSafeTransition`.

There are no component tests in this repo (vitest runs in `node` env), so verification is in the browser.

- [ ] **Step 1: Implement `AddGuestButton`** — + button (`aria-label` = popup title, round, small, `type="button"`). Open state shows `role="dialog" aria-modal="true"` overlay `fixed inset-0 z-50 bg-black/50`, card with title, Nome input (`required maxLength={40}`, autofocus), PIN input + "Nuovo PIN" (as today), Annulla + Aggiungi buttons, `ErrorLine`. On success: close, reset name. On open: clear name/message, fetch a new PIN via `suggestPin()` (keep `initialPin` as the first value). Esc key and backdrop click (`e.target === e.currentTarget`) close it. Remove `AddGuestForm`.
- [ ] **Step 2: Wire the page** — remove `<AddGuestForm>`; in each table's "Azioni" `<th>`, render the label and `<AddGuestButton>` right-aligned (`flex items-center justify-between gap-2`); role `"guest"` for Invitati, `"access"` for Accessi. Drop the `accessUsers.length > 0` guard; when empty, render `<tr><td colSpan={3} className="p-2 text-zinc-600">Nessun accesso</td></tr>`.
- [ ] **Step 3: Typecheck and lint** — Run: `npx tsc --noEmit && npm run lint` — Expected: no errors.
- [ ] **Step 4: Run tests** — Run: `npm test` — Expected: all pass.
- [ ] **Step 5: Commit**

```bash
git add src/components/host/GuestAdmin.tsx src/app/host/guests/page.tsx docs/superpowers/specs/2026-11-18-aggiungi-invitato-popup-design.md docs/superpowers/plans/2026-11-18-aggiungi-invitato-popup.md
git commit -m "feat(guests): add guest/access via + popup in table headers"
```

Browser check of the Review Focus items is done by the controller after review (needs a host login on the local dev server).

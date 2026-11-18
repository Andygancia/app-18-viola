# Salva solo se modificata Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In existing-mission rows, show Salva only after the host changes something.

**Architecture:** `MissionForm` gets a `dirty` state set by its form-level `onChange`; Salva renders when `isNew || dirty || pending`.

**Tech Stack:** Next.js 16 client component, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-18-salva-se-modificata-design.md`

## Global Constraints

- No migration. Never `next start`. Copy unchanged ("Salva", "Salvo...", "Salvato").

## Review Focus

- AudiencePicker radios/checkboxes, the recipients select and the deadline input must all make Salva appear (they are inputs inside the form, so the form onChange catches them — verify none stop propagation).
- Successful save hides Salva and still shows "Salvato" (the onChange that clears "Salvato" must not run on save).
- Thrown error or audienceError keeps Salva visible.
- New-mission popup: Salva always visible.
- Elimina keeps its place when Salva is hidden (row `flex gap-2`).

---

### Task 1: dirty-gated Salva

**Files:** Modify `src/components/host/MissionForm.tsx`.

- [ ] **Step 1:** add `const [dirty, setDirty] = useState(false)`; form `onChange` also `setDirty(true)`.
- [ ] **Step 2:** in the save success path set `setDirty(false)` only when `res.audienceError !== true`; leave it true on catch.
- [ ] **Step 3:** render the Salva button only when `isNew || dirty || pending`.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm run lint`, `npm test`; commit `feat(missions): show Salva only after a change`.

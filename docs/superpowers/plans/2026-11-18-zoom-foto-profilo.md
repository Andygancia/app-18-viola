# Zoom foto profilo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toccando la propria foto profilo nell'header invitato, la foto si apre grande e rotonda al centro dello schermo; un tocco ovunque la chiude.

**Architecture:** Nuovo componente client `AvatarZoom` (overlay fisso) in `src/components/vv/`; `GuestHeader` avvolge l'Avatar in un `<button>` solo quando `avatarUrl` non è null e gestisce lo stato aperto/chiuso.

**Tech Stack:** Next.js 16 (React client component), Tailwind v4 con varianti `motion-safe` personalizzate (rispettano "Animazioni ridotte").

**Spec:** `docs/superpowers/specs/2026-11-18-zoom-foto-profilo-design.md`

## Global Constraints

- Chiusura: **solo tocco ovunque** (nessuna ✕). Esc chiude anche (accessibilità tastiera, nessun elemento visibile).
- Foto: rotonda, centrata, `w-[70vw] max-w-[300px] aspect-square`, `object-cover`, bordo viola VV18 (`border-2 border-vv-violet`), sfondo `bg-black/75 backdrop-blur-sm`.
- Animazione: `motion-safe:animate-[vv-fade-in_220ms_ease-out_both]` (keyframe esistente in `globals.css`); nessuna animazione con Animazioni ridotte.
- Overlay: `role="dialog"`, `aria-modal="true"`, `aria-label="Foto profilo"` — così `SwipeTabs` blocca lo swipe (cerca `[aria-modal='true']`).
- Senza foto (`avatarUrl === null`): Avatar non cliccabile, nessun overlay.
- Solo header invitato; classifica/podio/host invariati. Nessuna migrazione.
- Verifiche browser solo con `npm run dev` (mai `next start`: usa il DB di produzione).

## Review Focus

1. Tocco sulla foto ingrandita stessa → deve chiudere anche lì (tocco *ovunque*), non solo sullo sfondo.
2. Il tocco che chiude non deve "passare" a elementi sotto (campanella/ingranaggio/tab): overlay a `z-index` sopra tutto e `fixed inset-0`.
3. Swipe orizzontale con overlay aperto → le schede non devono cambiare.
4. Invitato senza foto → toccare l'iniziale non fa nulla e non è un bottone.
5. Nome lungo nell'header → il bottone non deve rompere il `truncate` del nome (bottone `shrink-0`).

(Nessun test componente nel progetto: vitest gira in `environment: "node"` solo su logica; i punti sopra si verificano nel browser al Task 1 Step 4.)

---

### Task 1: AvatarZoom + header

**Files:**
- Create: `src/components/vv/AvatarZoom.tsx`
- Modify: `src/components/vv/GuestHeader.tsx` (riga con `<Avatar url={avatarUrl} name={name} tone="vv" />`)

**Interfaces:**
- Produces: `export function AvatarZoom({ url, open, onClose }: { url: string; open: boolean; onClose: () => void }): JSX.Element | null`

- [ ] **Step 1: Crea `AvatarZoom`** — `"use client"`; ritorna `null` se `!open`; altrimenti un `div` fisso `inset-0 z-[100] flex items-center justify-center` con le classi/attributi dei Global Constraints, `onClick={onClose}` sull'intero overlay (la foto non ferma la propagazione). `useEffect` mentre aperto: listener `keydown` Escape → `onClose`. `<img alt="" />` con `eslint-disable-next-line @next/next/no-img-element` come in `Avatar.tsx`.

- [ ] **Step 2: Aggancia in `GuestHeader`** — stato `const [zoomOpen, setZoomOpen] = useState(false)`. Se `avatarUrl`: `<button type="button" onClick={() => setZoomOpen(true)} aria-label="Ingrandisci foto profilo" className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac">` attorno all'Avatar, e `<AvatarZoom url={avatarUrl} open={zoomOpen} onClose={() => setZoomOpen(false)} />`. Altrimenti Avatar come oggi.

- [ ] **Step 3: Lint + typecheck**

Run: `npx tsc --noEmit && npx eslint src/components/vv/AvatarZoom.tsx src/components/vv/GuestHeader.tsx`
Expected: nessun errore.

- [ ] **Step 4: Verifica nel browser (`npm run dev`, invitato locale con foto)** — tocca avatar → foto rotonda centrata; tocca sfondo → chiude; riapri, tocca la foto → chiude; Esc chiude; con overlay aperto `document.querySelector("[aria-modal='true']")` non null; invitato senza foto → nessun `button[aria-label="Ingrandisci foto profilo"]`. Screenshot a 375px.

- [ ] **Step 5: Commit**

```bash
git add src/components/vv/AvatarZoom.tsx src/components/vv/GuestHeader.tsx
git commit -m "feat(guest): tap header avatar to zoom profile photo"
```

# Assegna punti (bonus + malus unificati) — design

## Intent
The host currently has two separate dashboard pages, Bonus and Malus. The host wants one place, "Assegna punti", to give points either way and see one combined history, with contested malus clearly flagged.

## Goals
- One host nav entry **Assegna punti** at `/host/punti`, replacing Bonus and Malus.
- Top: one form with a Bonus | Malus toggle. Shared guest picker (Tutti + checkboxes; selection survives toggling). Bonus fields: Punti. Malus fields: tipo (select) + Nota facoltativa. One Assegna button.
- Below: **Storico**, a single list of bonuses and malus mixed, newest first. Columns: icon slot, guest, title ("Bonus" for bonuses, malus type title for malus), points (+N green / −N), time, expand chevron.
- Contested malus show an orange warning-triangle icon while `status = contested`; once decided (a malus that has `contested_at` and is now confirmed/annulled) the icon stays but grey.
- Tapping a row expands it inline:
  - Bonus: Annulla button (same confirm as today).
  - Malus: note, reporter ("Host" if none), report time, status; if contested: contest time + Nota della contestazione; buttons via existing `MalusReviewButtons` (contested: Annulla malus / Confermo; active: Annulla); decided: status + penalty line as today.
- Contested counter badge moves from Malus to Assegna punti in the nav.
- `/host/bonus` and `/host/malus` redirect to `/host/punti`; guest `/malus` link updated.
- "Serate già salvate" warning kept at the top of the page.

## Non-goals
No DB/migration changes, no change to server actions, guest-side behaviour, or guest detail page.

## Approaches
1. **New `/host/punti` page reusing existing actions/components (chosen).** Fits the request directly, no migration, publish is a plain push.
2. Keep two pages and link them — rejected: doesn't give the single mixed table the host asked for.

## Builder's calls
- Expand state is local per row (multiple can be open). Use a button row with `aria-expanded`.
- Merge/sort happens on the server page; one client component `PointsAdmin` holds form + table. Old `BonusAdmin`/`MalusAdmin` removed if unused.
- Triangle as inline SVG (amber-500 / zinc-400), with accessible label "Contestato" / "Contestazione decisa".

-- Prova testuale: la missione può richiedere un testo scritto al posto della foto.
-- Foto e testo si escludono a vicenda (al massimo un tipo di prova per missione).

alter table public.missions
  add column requires_text boolean not null default false;

alter table public.missions
  add constraint missions_one_proof_kind
  check (not (requires_photo and requires_text));

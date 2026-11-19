-- Tutorial al primo accesso: l'invitato (o l'utente accesso) segna da solo di averlo completato;
-- il testo di benvenuto e' libero, editato dall'host e mostrato agli ospiti. Il reset serata non lo tocca.
alter table public.profiles add column tutorial_done_at timestamptz null;

alter table public.event_settings
  add column welcome_text text not null default ''
  check (char_length(welcome_text) <= 4000);

-- 0010 e 0014 concedono select/update per colonna: la nuova colonna va aggiunta a entrambi.
-- La policy profiles_update_own limita le righe alla propria.
grant select (tutorial_done_at) on public.profiles to authenticated;
grant update (tutorial_done_at) on public.profiles to authenticated;

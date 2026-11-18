-- Testo libero (editato dall'host) che spiega i punti bonus; mostrato agli ospiti. Il reset serata non lo tocca.
alter table public.event_settings
  add column bonus_points_text text not null default ''
  check (char_length(bonus_points_text) <= 4000);

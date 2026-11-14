-- Song requests: no more link, artist becomes optional.
-- The existing check (char_length(artist) <= 120) already accepts null.
alter table public.song_requests drop column if exists link;
alter table public.song_requests alter column artist drop not null;

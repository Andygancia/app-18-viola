-- Serate salvate: istantanea della serata (solo host).

create table public.saved_evenings (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  event_date date not null,
  created_at timestamptz not null default now()
);

create table public.saved_evening_guests (
  id bigint generated always as identity primary key,
  evening_id bigint not null references public.saved_evenings (id) on delete cascade,
  display_name text not null,
  checked_in_at timestamptz,
  points int not null,
  completed int not null,
  rank int not null
);
create index saved_evening_guests_evening_idx on public.saved_evening_guests (evening_id);

alter table public.saved_evenings enable row level security;
alter table public.saved_evening_guests enable row level security;

revoke all on public.saved_evenings, public.saved_evening_guests from anon, authenticated;
grant select, insert, delete on public.saved_evenings, public.saved_evening_guests to authenticated;
grant usage on sequence public.saved_evenings_id_seq, public.saved_evening_guests_id_seq
  to authenticated;

create policy saved_evenings_host on public.saved_evenings
  for all to authenticated using (public.is_host()) with check (public.is_host());
create policy saved_evening_guests_host on public.saved_evening_guests
  for all to authenticated using (public.is_host()) with check (public.is_host());

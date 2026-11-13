-- Invitati creati dall'host, accesso con nome + PIN di 4 cifre.

alter table public.profiles add column login_name text;
update public.profiles set login_name = lower(username);
alter table public.profiles
  alter column login_name set not null,
  add constraint profiles_login_name_len check (char_length(login_name) between 1 and 40),
  add constraint profiles_login_name_key unique (login_name);

alter table public.profiles alter column checked_in_at set default null;

-- Gli invitati non possono rinominarsi: aggiornano solo rules_accepted_at.
revoke update (display_name) on public.profiles from authenticated;

create table public.guest_pins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  pin text not null unique check (pin ~ '^\d{4}$')
);
alter table public.guest_pins enable row level security;
revoke all on public.guest_pins from anon, authenticated;
grant select on public.guest_pins to authenticated;
create policy guest_pins_select_host on public.guest_pins
  for select to authenticated using (public.is_host());

create table public.login_attempts (
  login_name text primary key,
  failures int not null default 0,
  locked_until timestamptz
);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;

alter table public.event_settings drop column join_code;

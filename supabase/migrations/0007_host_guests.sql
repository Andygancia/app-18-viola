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

-- Atomic attempt counter: counts the attempt BEFORE the PIN is checked.
-- 5 wrong attempts are allowed; the 6th (even with the right PIN) is locked for 5 minutes.
-- After the lock expires the counter restarts.
create function public.register_login_attempt(p_login_name text)
returns table (failures int, locked_until timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  return query
  insert into public.login_attempts as la (login_name, failures, locked_until)
  values (p_login_name, 1, null)
  on conflict (login_name) do update set
    failures = case
      when la.locked_until is not null and la.locked_until <= now() then 1
      else la.failures + 1 end,
    locked_until = case
      when la.locked_until is not null and la.locked_until <= now() then null
      when la.failures + 1 > 5 then coalesce(la.locked_until, now() + interval '5 minutes')
      else la.locked_until end
  returning la.failures, la.locked_until;
end;
$$;
revoke all on function public.register_login_attempt(text) from public, anon, authenticated;
grant execute on function public.register_login_attempt(text) to service_role;

alter table public.event_settings drop column join_code;

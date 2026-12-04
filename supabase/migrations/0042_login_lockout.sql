-- Escalating login lockout: 5 min -> 1 hour -> permanent (host names are always 5 min).
-- lock_level grows only when a timed lock expires. A permanent block is locked_until = 'infinity'.
alter table public.login_attempts add column lock_level int not null default 0;

-- When the host code was last set (used to force the move to an 8-digit code).
alter table public.profiles add column host_code_set_at timestamptz null;
grant select (host_code_set_at) on public.profiles to authenticated;

create or replace function public.register_login_attempt(p_login_name text)
returns table (failures int, locked_until timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_row public.login_attempts%rowtype;
  v_is_host boolean;
  v_failures int;
  v_locked timestamptz;
  v_level int;
begin
  insert into public.login_attempts (login_name, failures, locked_until)
  values (p_login_name, 0, null)
  on conflict (login_name) do nothing;

  select * into v_row from public.login_attempts where login_name = p_login_name for update;

  v_failures := v_row.failures;
  v_locked := v_row.locked_until;
  v_level := v_row.lock_level;

  if v_locked is not null and v_locked <> 'infinity' and v_locked <= now() then
    v_failures := 1;
    v_locked := null;
    v_level := v_level + 1;
  else
    v_failures := v_failures + 1;
    if v_failures > 5 and v_locked is null then
      select exists (
        select 1 from public.profiles p where p.login_name = p_login_name and p.is_host
      ) into v_is_host;
      if v_is_host or v_level = 0 then
        v_locked := now() + interval '5 minutes';
      elsif v_level = 1 then
        v_locked := now() + interval '1 hour';
      else
        v_locked := 'infinity';
      end if;
    end if;
  end if;

  update public.login_attempts
  set failures = v_failures, locked_until = v_locked, lock_level = v_level
  where login_name = p_login_name;

  return query select v_failures, v_locked;
end;
$$;
revoke all on function public.register_login_attempt(text) from public, anon, authenticated;
grant execute on function public.register_login_attempt(text) to service_role;

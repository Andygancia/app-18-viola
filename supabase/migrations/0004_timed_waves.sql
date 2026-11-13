-- Timed missions and waves.

create table public.waves (
  id bigint generated always as identity primary key,
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'released')),
  scheduled_at timestamptz,
  released_at timestamptz,
  target_mode text not null default 'all' check (target_mode in ('all', 'random')),
  target_count int check (target_count > 0),
  check (status <> 'scheduled' or scheduled_at is not null),
  check (target_mode <> 'random' or target_count is not null)
);

alter table public.waves enable row level security;
create policy waves_host_all on public.waves for all to authenticated
  using (public.is_host()) with check (public.is_host());

alter table public.missions
  add column duration_minutes int check (duration_minutes > 0),
  add column deadline_at timestamptz,
  add column wave_id bigint references public.waves (id) on delete set null,
  add constraint missions_wave_kind check (wave_id is null or kind in ('individual', 'group'));

alter table public.assignments
  add column released_at timestamptz not null default now(),
  add column expires_at timestamptz;

-- expires_at = earliest of (released_at + duration) and the fixed deadline.
create or replace function public.set_assignment_expiry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
  by_duration timestamptz;
begin
  select duration_minutes, deadline_at into m from public.missions where id = new.mission_id;
  if m.duration_minutes is not null then
    by_duration := new.released_at + m.duration_minutes * interval '1 minute';
  end if;
  new.expires_at := least(by_duration, m.deadline_at);
  return new;
end;
$$;

drop trigger if exists set_assignment_expiry on public.assignments;
create trigger set_assignment_expiry
  before insert on public.assignments
  for each row execute function public.set_assignment_expiry();

-- Editing a mission's duration/deadline re-computes the expiry of its existing assignments.
create or replace function public.refresh_assignment_expiry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.assignments a
  set expires_at = least(
        case when new.duration_minutes is not null
             then a.released_at + new.duration_minutes * interval '1 minute' end,
        new.deadline_at),
      -- a later expiry re-arms the 5-minute reminder
      reminded_at = case
        when least(
               case when new.duration_minutes is not null
                    then a.released_at + new.duration_minutes * interval '1 minute' end,
               new.deadline_at) > a.expires_at
          or a.expires_at is null
        then null else a.reminded_at end
  where a.mission_id = new.id;
  return new;
end;
$$;

drop trigger if exists refresh_assignment_expiry on public.missions;
create trigger refresh_assignment_expiry
  after update of duration_minutes, deadline_at on public.missions
  for each row
  when (old.duration_minutes is distinct from new.duration_minutes
        or old.deadline_at is distinct from new.deadline_at)
  execute function public.refresh_assignment_expiry();

-- Submissions must be made before the assignment expires.
drop policy if exists submissions_guest_insert on public.submissions;
create policy submissions_guest_insert on public.submissions for insert to authenticated
  with check (
    submitted_by = auth.uid()
    and public.current_phase() = 'missions'
    and private.is_my_assignment(assignment_id)
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and (a.expires_at is null or now() < a.expires_at)
    )
  );

-- Database clock for the app (never trust the phone's or the Node clock for deadlines).
create or replace function public.server_now()
returns timestamptz
language sql
stable
as $$ select now() $$;
grant execute on function public.server_now() to authenticated, service_role;

-- Releases a wave: creates assignments for all missions of the wave.
create or replace function public.release_wave(p_wave_id bigint)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.waves%rowtype;
  player_ids uuid[];
  group_ids bigint[];
  created int := 0;
  n int;
begin
  select * into w from public.waves where id = p_wave_id for update;
  if not found then
    raise exception 'wave_not_found';
  end if;
  if w.status = 'released' then
    return 0;
  end if;
  if (select phase from public.event_settings where id = 1) <> 'missions' then
    raise exception 'phase_not_missions';
  end if;

  if w.target_mode = 'random' then
    player_ids := array(
      select id from public.profiles
      where not is_host and checked_in_at is not null
      order by random() limit w.target_count);
    group_ids := array(select id from public.groups order by random() limit w.target_count);
  else
    player_ids := array(
      select id from public.profiles where not is_host and checked_in_at is not null);
    group_ids := array(select id from public.groups);
  end if;

  insert into public.assignments (mission_id, user_id)
  select m.id, p
  from public.missions m, unnest(player_ids) as p
  where m.wave_id = p_wave_id and m.active and m.kind = 'individual'
  on conflict do nothing;
  get diagnostics n = row_count;
  created := created + n;

  insert into public.assignments (mission_id, group_id)
  select m.id, g
  from public.missions m, unnest(group_ids) as g
  where m.wave_id = p_wave_id and m.active and m.kind = 'group'
  on conflict do nothing;
  get diagnostics n = row_count;
  created := created + n;

  update public.waves set status = 'released', released_at = now() where id = p_wave_id;
  return created;
end;
$$;

create or replace function public.release_due_waves()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  w record;
  launched int := 0;
begin
  if (select phase from public.event_settings where id = 1) <> 'missions' then
    return 0;
  end if;
  for w in
    select id from public.waves
    where status = 'scheduled' and scheduled_at <= now()
    order by scheduled_at, id
  loop
    perform public.release_wave(w.id);
    launched := launched + 1;
  end loop;
  return launched;
end;
$$;

revoke execute on function public.release_wave(bigint) from public, anon, authenticated;
revoke execute on function public.release_due_waves() from public, anon, authenticated;
grant execute on function public.release_wave(bigint) to service_role;
grant execute on function public.release_due_waves() to service_role;

-- Realtime: guests get new assignments pushed (RLS applies).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assignments'
  ) then
    alter publication supabase_realtime add table public.assignments;
  end if;
end;
$$;

-- Cron: release due waves every minute.
create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'release-due-waves') then
    perform cron.unschedule('release-due-waves');
  end if;
  perform cron.schedule('release-due-waves', '* * * * *', 'select public.release_due_waves()');
end;
$$;

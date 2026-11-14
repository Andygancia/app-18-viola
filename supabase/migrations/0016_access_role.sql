-- Tipo di utente e disabilitazione dell'account.
--   role 'guest': invitato normale (anche l'host, che ha is_host = true).
--   role 'access': vede solo il QR d'ingresso; escluso da missioni, gruppi, classifica, notifiche di gioco.
--   disabled_at: impostato dall'host insieme al ban di Supabase Auth; il proxy lo controlla a ogni richiesta.
alter table public.profiles
  add column role text not null default 'guest'
    constraint profiles_role_check check (role in ('guest', 'access')),
  add column disabled_at timestamptz null;

-- 0010 concede select per colonna: le nuove colonne vanno aggiunte. Nessun grant di update:
-- solo il service role cambia role e disabled_at.
grant select (role, disabled_at) on public.profiles to authenticated;

-- leaderboard(): ridefinita da 0014, stessa firma; esclude gli utenti accesso.
create or replace function public.leaderboard()
returns table (user_id uuid, display_name text, nickname text, avatar_path text, points int, completed int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_host()
     and not coalesce((select leaderboard_visible from public.event_settings where id = 1), false) then
    raise exception 'leaderboard_hidden';
  end if;
  return query
  with scored as (
    select p.id as uid, a.id as aid, m.points as pts
    from public.profiles p
    join public.assignments a
      on a.user_id = p.id
      or a.group_id = (select gm.group_id from public.group_members gm where gm.user_id = p.id)
    join public.missions m on m.id = a.mission_id
    where not p.is_host and p.role = 'guest'
      and exists (
        select 1 from public.submissions s
        where s.assignment_id = a.id and s.status = 'approved'
      )
  )
  select p.id, p.display_name, p.nickname, p.avatar_path,
         coalesce(sum(sc.pts), 0)::int, count(sc.aid)::int
  from public.profiles p
  left join scored sc on sc.uid = p.id
  where not p.is_host and p.role = 'guest'
  group by p.id, p.display_name, p.nickname, p.avatar_path
  order by 5 desc, p.display_name asc;
end;
$$;

revoke execute on function public.leaderboard() from public, anon;
grant execute on function public.leaderboard() to authenticated;

-- notify_users(): ridefinita da 0006; niente notifiche agli host ne' agli utenti accesso.
create or replace function public.notify_users(
  p_user_ids uuid[],
  p_kind text,
  p_title text,
  p_body text,
  p_url text default '/home'
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  insert into public.notifications (user_id, kind, title, body, url)
  select p.id, p_kind, p_title, p_body, p_url
  from public.profiles p
  where p.id in (select distinct u from unnest(p_user_ids) as u)
    and not p.is_host and p.role = 'guest';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.notify_users(uuid[], text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.notify_users(uuid[], text, text, text, text) to service_role;

-- Notifica di fase e classifica: ridefinita da 0006; i giocatori sono solo gli invitati.
create or replace function public.notify_event_settings_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  players uuid[];
begin
  players := array(select id from public.profiles where not is_host and role = 'guest');
  if new.phase = 'missions' and old.phase is distinct from new.phase then
    perform public.notify_users(players, 'missions_started',
      'Le missioni sono iniziate!', 'Apri l''app per scoprire le tue missioni.');
  end if;
  if new.leaderboard_visible and not old.leaderboard_visible then
    perform public.notify_users(players, 'leaderboard_revealed',
      'La classifica è online!', 'Scopri chi ha vinto.');
  end if;
  return new;
end;
$$;

-- release_wave(): ridefinita da 0012; gli utenti accesso non ricevono missioni,
-- nemmeno se hanno checked_in_at o compaiono in mission_audience.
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
  recipients uuid[];
  created int := 0;
  n int;
  got uuid[];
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
      where not is_host and role = 'guest' and checked_in_at is not null
      order by random() limit w.target_count);
    group_ids := array(select id from public.groups order by random() limit w.target_count);
  else
    player_ids := array(
      select id from public.profiles
      where not is_host and role = 'guest' and checked_in_at is not null);
    group_ids := array(select id from public.groups);
  end if;

  with ins as (
    insert into public.assignments (mission_id, user_id)
    select m.id, p
    from public.missions m, unnest(player_ids) as p
    where m.wave_id = p_wave_id and m.active and m.kind = 'individual'
      and m.audience <> 'only'
      and not (m.audience = 'except' and exists (
        select 1 from public.mission_audience a where a.mission_id = m.id and a.user_id = p))
    on conflict do nothing
    returning user_id
  )
  select count(*), coalesce(array_agg(user_id), '{}') into n, got from ins;
  created := created + n;
  recipients := got;

  with ins as (
    insert into public.assignments (mission_id, user_id)
    select m.id, a.user_id
    from public.missions m
    join public.mission_audience a on a.mission_id = m.id
    join public.profiles pr on pr.id = a.user_id
    where m.wave_id = p_wave_id and m.active and m.kind = 'individual'
      and m.audience = 'only'
      and not pr.is_host and pr.role = 'guest' and pr.checked_in_at is not null
    on conflict do nothing
    returning user_id
  )
  select count(*), coalesce(array_agg(user_id), '{}') into n, got from ins;
  created := created + n;
  recipients := recipients || got;

  with ins as (
    insert into public.assignments (mission_id, group_id)
    select m.id, g
    from public.missions m, unnest(group_ids) as g
    where m.wave_id = p_wave_id and m.active and m.kind = 'group'
      and m.audience <> 'only'
      and not (m.audience = 'except' and exists (
        select 1 from public.group_members gm
        join public.mission_audience a on a.user_id = gm.user_id and a.mission_id = m.id
        where gm.group_id = g))
    union
    select m.id, gm.group_id
    from public.missions m
    join public.mission_audience a on a.mission_id = m.id
    join public.group_members gm on gm.user_id = a.user_id
    where m.wave_id = p_wave_id and m.active and m.kind = 'group'
      and m.audience = 'only'
    on conflict do nothing
    returning group_id
  )
  select count(*), coalesce(array_agg(group_id), '{}') into n, group_ids from ins;
  created := created + n;
  recipients := recipients || array(
    select user_id from public.group_members where group_id = any (group_ids));

  update public.waves set status = 'released', released_at = now() where id = p_wave_id;

  if cardinality(recipients) > 0 then
    perform public.notify_users(recipients, 'wave_released',
      'Nuove missioni: ' || w.name, 'Hai nuove missioni da completare.');
  end if;
  return created;
end;
$$;

revoke execute on function public.release_wave(bigint) from public, anon, authenticated;
grant execute on function public.release_wave(bigint) to service_role;

-- set_mission_audience(): ridefinita da 0013; salva solo id di invitati (niente host ne' accessi).
create or replace function public.set_mission_audience(
  p_mission_id bigint,
  p_audience text,
  p_user_ids uuid[]
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated int;
begin
  if not public.is_host() then
    raise exception 'not_host';
  end if;
  update public.missions
    set audience = p_audience
    where id = p_mission_id and kind in ('individual', 'group');
  get diagnostics updated = row_count;
  if updated = 0 then
    return false;
  end if;
  delete from public.mission_audience where mission_id = p_mission_id;
  if p_audience <> 'all' then
    -- Only existing non-host guests: ids deleted meanwhile, a host id or an access id are skipped.
    insert into public.mission_audience (mission_id, user_id)
      select distinct p_mission_id, p.id
      from unnest(p_user_ids) as u
      join public.profiles p on p.id = u and not p.is_host and p.role = 'guest';
  end if;
  return true;
end;
$$;

revoke all on function public.set_mission_audience(bigint, text, uuid[]) from public, anon;
grant execute on function public.set_mission_audience(bigint, text, uuid[]) to authenticated;

-- reset_evening() resta invariata: cancella tutti i non-host, utenti accesso compresi.

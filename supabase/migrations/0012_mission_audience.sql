-- Pubblico di una missione: a tutti ('all'), a tutti tranne alcuni ('except') o solo ad alcuni ('only').
-- La lista degli ospiti esclusi/scelti vive in mission_audience; la vede e la modifica solo l'host.

alter table public.missions
  add column audience text not null default 'all'
  check (audience in ('all', 'except', 'only'));

create table public.mission_audience (
  mission_id bigint not null references public.missions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (mission_id, user_id)
);

alter table public.mission_audience enable row level security;

create policy mission_audience_host on public.mission_audience
  for all using (public.is_host()) with check (public.is_host());

-- Redefined from 0006: same behaviour, plus the audience filters.
--   individual 'except': skip excluded guests; 'only': the chosen checked-in guests, ignoring the draw.
--   group 'except': skip teams with an excluded member; 'only': teams with a chosen member, ignoring the draw.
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
      where not is_host and checked_in_at is not null
      order by random() limit w.target_count);
    group_ids := array(select id from public.groups order by random() limit w.target_count);
  else
    player_ids := array(
      select id from public.profiles where not is_host and checked_in_at is not null);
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
      and not pr.is_host and pr.checked_in_at is not null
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

-- Redefined from 0009: also puts every mission's audience back to 'all'.
create or replace function public.reset_evening()
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  guest_ids uuid[];
begin
  guest_ids := array(select id from public.profiles where not is_host);

  -- (il database rifiuta update/delete senza where: da qui i "where true")
  -- Impostazioni prima delle notifiche: i trigger sulle impostazioni non devono lasciare righe.
  update public.event_settings set phase = 'arrival', leaderboard_visible = false where id = 1;
  update public.waves set status = 'draft', scheduled_at = null, released_at = null where true;
  update public.missions set audience = 'all' where true;

  delete from public.mission_audience where true;
  delete from public.submissions where true;
  delete from public.assignments where true;
  delete from public.group_members where true;
  delete from public.groups where true;
  delete from public.song_requests where true;
  delete from public.login_attempts where true;
  delete from public.webauthn_challenges where true;
  delete from public.passkeys where user_id = any (guest_ids);
  delete from public.push_subscriptions where user_id = any (guest_ids);
  delete from public.guest_pins where user_id = any (guest_ids);
  -- Missioni "specific" (target_user_id punta a un profilo).
  delete from public.missions where kind = 'specific' or target_user_id = any (guest_ids);
  delete from public.notifications where true;

  return guest_ids;
end;
$$;

revoke all on function public.reset_evening() from public, anon, authenticated;
grant execute on function public.reset_evening() to service_role;

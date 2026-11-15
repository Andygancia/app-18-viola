-- Punti bonus: assegnati dall'host a uno o piu' invitati, fuori dalle missioni.
create table public.bonus_points (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  points int not null check (points between 1 and 1000),
  created_at timestamptz not null default now()
);
create index bonus_points_user_idx on public.bonus_points (user_id);

-- Nessun accesso diretto: solo il service role (via award_bonus e le query del server).
alter table public.bonus_points enable row level security;
revoke all on public.bonus_points from anon, authenticated;

-- Nuovo tipo di notifica.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'missions_started', 'wave_released', 'specific_mission',
  'expiry_reminder', 'submission_reviewed', 'leaderboard_revealed', 'bonus'));

-- award_bonus(): valida i destinatari (solo invitati attivi), inserisce e notifica in un'unica chiamata.
create or replace function public.award_bonus(p_user_ids uuid[], p_points int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  ids uuid[];
  n int;
begin
  if p_points is null or p_points < 1 or p_points > 1000 then
    raise exception 'invalid_points';
  end if;
  ids := array(select distinct u from unnest(coalesce(p_user_ids, '{}')) as u);
  if cardinality(ids) = 0 then
    raise exception 'no_guests';
  end if;
  if (select count(*) from public.profiles p
      where p.id = any (ids) and p.role = 'guest' and not p.is_host and p.disabled_at is null)
     <> cardinality(ids) then
    raise exception 'invalid_guest';
  end if;
  insert into public.bonus_points (user_id, points)
    select u, p_points from unnest(ids) as u;
  get diagnostics n = row_count;
  perform public.notify_users(ids, 'bonus', 'BONUS', '+' || p_points || ' punti');
  return n;
end;
$$;

revoke execute on function public.award_bonus(uuid[], int) from public, anon, authenticated;
grant execute on function public.award_bonus(uuid[], int) to service_role;

-- leaderboard(): ridefinita da 0016, stessa firma; punti = missioni + bonus.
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
  ),
  mission_totals as (
    select sc.uid, sum(sc.pts) as pts, count(sc.aid) as done
    from scored sc
    group by sc.uid
  ),
  bonus_totals as (
    select b.user_id as uid, sum(b.points) as pts
    from public.bonus_points b
    group by b.user_id
  )
  select p.id, p.display_name, p.nickname, p.avatar_path,
         (coalesce(mt.pts, 0) + coalesce(bt.pts, 0))::int,
         coalesce(mt.done, 0)::int
  from public.profiles p
  left join mission_totals mt on mt.uid = p.id
  left join bonus_totals bt on bt.uid = p.id
  where not p.is_host and p.role = 'guest'
  order by 5 desc, p.display_name asc;
end;
$$;

revoke execute on function public.leaderboard() from public, anon;
grant execute on function public.leaderboard() to authenticated;

-- my_points(): ridefinita da 0003, stessa firma; punti = missioni + bonus.
create or replace function public.my_points()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select (
    coalesce((
      select sum(m.points)
      from public.assignments a
      join public.missions m on m.id = a.mission_id
      where (
          a.user_id = auth.uid()
          or a.group_id = (select gm.group_id from public.group_members gm where gm.user_id = auth.uid())
        )
        and exists (
          select 1 from public.submissions s
          where s.assignment_id = a.id and s.status = 'approved'
        )
    ), 0)
    + coalesce((select sum(b.points) from public.bonus_points b where b.user_id = auth.uid()), 0)
  )::int;
$$;

revoke execute on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

-- reset_evening(): ridefinita da 0012; cancella anche i bonus.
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
  delete from public.bonus_points where true;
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

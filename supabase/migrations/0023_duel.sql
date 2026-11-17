-- Duello (1 contro 1): due invitati ricevono la stessa missione, vince chi invia la prova per primo.

-- Nuovo tipo di missione.
alter table public.missions drop constraint missions_kind_check;
alter table public.missions add constraint missions_kind_check
  check (kind in ('individual', 'specific', 'group', 'duel'));

-- Coppie: solo host (nessun accesso agli invitati).
create table public.duels (
  id bigint generated always as identity primary key,
  mission_id bigint not null references public.missions (id) on delete cascade,
  notified_winner bigint null,
  created_at timestamptz default now()
);

alter table public.duels enable row level security;
create policy duels_host_all on public.duels for all to authenticated
  using (public.is_host()) with check (public.is_host());
revoke all on public.duels from anon;

-- Ogni assegnazione di un duello punta alla sua coppia.
alter table public.assignments
  add column duel_id bigint null references public.duels (id) on delete cascade,
  add constraint assignments_duel_user check (duel_id is null or user_id is not null);
create index assignments_duel_idx on public.assignments (duel_id) where duel_id is not null;

-- Piano: seconda persona del duello e nuovo tipo di destinatario.
alter table public.mission_plan
  add column user2_id uuid null references public.profiles (id) on delete set null;
alter table public.mission_plan drop constraint mission_plan_target_check;
alter table public.mission_plan add constraint mission_plan_target_check
  check (target in ('user', 'group', 'all', 'random', 'duel'));

-- Vincitore: la prova approvata piu' vecchia della coppia (a parita', l'id della prova).
create function private.duel_winner(p_duel bigint)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select a.id from public.assignments a
  join public.submissions s on s.assignment_id = a.id and s.status = 'approved'
  where a.duel_id = p_duel
  order by s.created_at, s.id
  limit 1;
$$;

revoke all on function private.duel_winner(bigint) from public, anon, authenticated;

-- set_submission_status(): ridefinita da 0003; le prove dei duelli sono sempre approvate.
create or replace function public.set_submission_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  auto boolean;
begin
  -- Ora di invio = ora di salvataggio sul server (decide il vincitore del duello): mai quella del client.
  new.created_at := now();
  select auto_approve into auto from public.event_settings where id = 1;
  if coalesce(auto, false) then
    new.status := 'approved';
    new.reviewed_at := now();
  else
    new.status := 'pending';
    new.reviewed_at := null;
  end if;
  if exists (
    select 1 from public.assignments a
    join public.missions m on m.id = a.mission_id
    where a.id = new.assignment_id and m.kind = 'duel'
  ) then
    new.status := 'approved';
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;

-- Guardia: chi arriva dopo che l'avversario ha gia' una prova approvata perde il duello.
-- Il lock serializza gli invii concorrenti della stessa coppia.
create function private.guard_duel_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  d bigint;
begin
  select a.duel_id into d from public.assignments a where a.id = new.assignment_id;
  if d is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('duel:' || d));
  if exists (
    select 1 from public.assignments a
    join public.submissions s on s.assignment_id = a.id and s.status = 'approved'
    where a.duel_id = d and a.id <> new.assignment_id
  ) then
    raise exception 'duel_lost';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_duel_submission() from public, anon, authenticated;

create trigger guard_duel_submission
  before insert on public.submissions
  for each row execute function private.guard_duel_submission();

-- leaderboard(): ridefinita da 0017; nei duelli conta solo il vincitore.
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
      and (a.duel_id is null or private.duel_winner(a.duel_id) = a.id)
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

-- my_points(): ridefinita da 0017; nei duelli conta solo il vincitore.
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
        and (a.duel_id is null or private.duel_winner(a.duel_id) = a.id)
    ), 0)
    + coalesce((select sum(b.points) from public.bonus_points b where b.user_id = auth.uid()), 0)
  )::int;
$$;

revoke execute on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

-- reset_evening(): ridefinita da 0020; cancella anche i duelli.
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
  update public.event_settings set phase = 'arrival', leaderboard_visible = false, shuttle_trip = 'auto', shuttle_return_at = null,
    plan_window_start = null, plan_window_end = null, plan_generated_at = null, plan_stale = false where id = 1;
  update public.profiles set shuttle_out = false, shuttle_back = false, back_boarded_at = null
    where shuttle_out or shuttle_back or back_boarded_at is not null;
  update public.waves set status = 'draft', scheduled_at = null, released_at = null where true;
  update public.missions set audience = 'all' where true;

  delete from public.mission_plan where true;
  delete from public.mission_audience where true;
  delete from public.bonus_points where true;
  delete from public.submissions where true;
  delete from public.assignments where true;
  delete from public.duels where true;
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

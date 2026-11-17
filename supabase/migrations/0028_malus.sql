-- Malus: gli invitati si segnalano a vicenda per infrazioni che tolgono punti; l'host rivede.
-- Catalogo dei malus (modificabile dall'host, leggibile dagli invitati).
create table public.malus_types (
  id bigint generated always as identity primary key,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  points int not null check (points between 1 and 1000),
  position int not null default 0,
  created_at timestamptz default now()
);

alter table public.malus_types enable row level security;
create policy malus_types_select on public.malus_types for select to authenticated
  using (true);
create policy malus_types_host_all on public.malus_types for all to authenticated
  using (public.is_host()) with check (public.is_host());
revoke all on public.malus_types from anon;

-- Segnalazioni: titolo e punti sono copiati dal catalogo (le modifiche successive non le toccano).
-- Nessun accesso diretto: il segnalante non deve mai essere visibile agli invitati.
create table public.malus_reports (
  id bigint generated always as identity primary key,
  target_id uuid not null references public.profiles (id) on delete cascade,
  reporter_id uuid null references public.profiles (id) on delete set null,
  malus_type_id bigint null references public.malus_types (id) on delete set null,
  title text not null,
  points int not null check (points between 1 and 1000),
  note text null check (char_length(note) <= 200),
  status text not null default 'active' check (status in ('active', 'contested', 'confirmed', 'annulled')),
  created_at timestamptz not null default now(),
  contested_at timestamptz null,
  reviewed_at timestamptz null
);
create index malus_reports_dup_idx on public.malus_reports (target_id, malus_type_id, created_at desc);

alter table public.malus_reports enable row level security;
revoke all on public.malus_reports from anon, authenticated;

-- Penalita': falsa segnalazione (al segnalante) o contestazione respinta (al bersaglio).
create table public.malus_penalties (
  id bigint generated always as identity primary key,
  report_id bigint not null references public.malus_reports (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  points int not null,
  reason text not null check (reason in ('false_report', 'rejected_contest')),
  created_at timestamptz not null default now(),
  unique (report_id, reason)
);

alter table public.malus_penalties enable row level security;
revoke all on public.malus_penalties from anon, authenticated;

-- Nuovi tipi di notifica (elenco completo da 0024 + 'malus', 'malus_reviewed').
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'missions_started', 'wave_released', 'specific_mission',
  'expiry_reminder', 'submission_reviewed', 'leaderboard_revealed', 'bonus', 'duel',
  'malus', 'malus_reviewed'));

-- report_malus(): un invitato ne segnala un altro; il malus si applica subito.
-- L'advisory lock serializza le segnalazioni concorrenti dello stesso bersaglio e tipo.
create function public.report_malus(p_target uuid, p_malus_type bigint, p_note text default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  mt public.malus_types;
  note_clean text := nullif(btrim(coalesce(p_note, '')), '');
  new_id bigint;
begin
  if public.current_phase() <> 'missions' then
    raise exception 'not_missions_phase';
  end if;
  if p_target is not distinct from me then
    raise exception 'self_report';
  end if;
  if (select count(*) from public.profiles p
      where p.id in (me, p_target) and p.role = 'guest' and not p.is_host and p.disabled_at is null) <> 2 then
    raise exception 'invalid_guest';
  end if;
  select * into mt from public.malus_types where id = p_malus_type;
  if not found then
    raise exception 'invalid_malus';
  end if;
  if char_length(note_clean) > 200 then
    raise exception 'note_too_long';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_target::text || ':' || p_malus_type::text, 0));
  if exists (
    select 1 from public.malus_reports r
    where r.target_id = p_target and r.malus_type_id = p_malus_type
      and r.status <> 'annulled' and r.created_at > now() - interval '5 minutes'
  ) then
    raise exception 'duplicate';
  end if;

  insert into public.malus_reports (target_id, reporter_id, malus_type_id, title, points, note)
    values (p_target, me, mt.id, mt.title, mt.points, note_clean)
    returning id into new_id;
  perform public.notify_users(array[p_target], 'malus', 'MALUS',
    '-' || mt.points || ' punti · ' || mt.title, '/malus');
  return new_id;
end;
$$;

revoke execute on function public.report_malus(uuid, bigint, text) from public, anon;
grant execute on function public.report_malus(uuid, bigint, text) to authenticated;

-- host_assign_malus(): l'host assegna un malus a piu' invitati (senza segnalante, fase o duplicati).
create function public.host_assign_malus(p_user_ids uuid[], p_malus_type bigint, p_note text default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  ids uuid[];
  mt public.malus_types;
  note_clean text := nullif(btrim(coalesce(p_note, '')), '');
  n int;
begin
  ids := array(select distinct u from unnest(coalesce(p_user_ids, '{}')) as u);
  if cardinality(ids) = 0 then
    raise exception 'no_guests';
  end if;
  if (select count(*) from public.profiles p
      where p.id = any (ids) and p.role = 'guest' and not p.is_host and p.disabled_at is null)
     <> cardinality(ids) then
    raise exception 'invalid_guest';
  end if;
  select * into mt from public.malus_types where id = p_malus_type;
  if not found then
    raise exception 'invalid_malus';
  end if;
  if char_length(note_clean) > 200 then
    raise exception 'note_too_long';
  end if;

  insert into public.malus_reports (target_id, reporter_id, malus_type_id, title, points, note)
    select u, null, mt.id, mt.title, mt.points, note_clean from unnest(ids) as u;
  get diagnostics n = row_count;
  perform public.notify_users(ids, 'malus', 'MALUS',
    '-' || mt.points || ' punti · ' || mt.title, '/malus');
  return n;
end;
$$;

revoke execute on function public.host_assign_malus(uuid[], bigint, text) from public, anon, authenticated;
grant execute on function public.host_assign_malus(uuid[], bigint, text) to service_role;

-- contest_malus(): solo il bersaglio, solo durante le missioni, solo se il malus e' ancora attivo.
create function public.contest_malus(p_report bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.malus_reports;
begin
  if public.current_phase() <> 'missions' then
    raise exception 'not_missions_phase';
  end if;
  select * into r from public.malus_reports
    where id = p_report and target_id = auth.uid() for update;
  if not found then
    raise exception 'not_found';
  end if;
  if r.status <> 'active' then
    raise exception 'not_contestable';
  end if;
  update public.malus_reports set status = 'contested', contested_at = now() where id = p_report;
end;
$$;

revoke execute on function public.contest_malus(bigint) from public, anon;
grant execute on function public.contest_malus(bigint) to authenticated;

-- review_malus(): decisione dell'host. 'annul' (da attivo o contestato) rende i punti al bersaglio
-- e penalizza il segnalante; 'confirm' (solo da contestato) penalizza il bersaglio.
create function public.review_malus(p_report bigint, p_decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.malus_reports;
begin
  if p_decision is null or p_decision not in ('annul', 'confirm') then
    raise exception 'invalid_decision';
  end if;
  select * into r from public.malus_reports where id = p_report for update;
  if not found then
    raise exception 'not_found';
  end if;

  if p_decision = 'annul' then
    if r.status not in ('active', 'contested') then
      raise exception 'invalid_state';
    end if;
    update public.malus_reports set status = 'annulled', reviewed_at = now() where id = p_report;
    perform public.notify_users(array[r.target_id], 'malus_reviewed', 'Malus annullato',
      '+' || r.points || ' punti · ' || r.title, '/malus');
    if r.reporter_id is not null then
      insert into public.malus_penalties (report_id, user_id, points, reason)
        values (r.id, r.reporter_id, r.points, 'false_report');
      perform public.notify_users(array[r.reporter_id], 'malus_reviewed', 'Segnalazione respinta',
        '-' || r.points || ' punti · ' || r.title, '/malus');
    end if;
  else
    if r.status <> 'contested' then
      raise exception 'invalid_state';
    end if;
    update public.malus_reports set status = 'confirmed', reviewed_at = now() where id = p_report;
    insert into public.malus_penalties (report_id, user_id, points, reason)
      values (r.id, r.target_id, r.points, 'rejected_contest');
    perform public.notify_users(array[r.target_id], 'malus_reviewed', 'Contestazione respinta',
      '-' || r.points || ' punti · ' || r.title, '/malus');
  end if;
end;
$$;

revoke execute on function public.review_malus(bigint, text) from public, anon, authenticated;
grant execute on function public.review_malus(bigint, text) to service_role;

-- my_malus(): i malus ricevuti dall'invitato, senza mai esporre il segnalante.
create function public.my_malus()
returns table (id bigint, title text, points int, note text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.title, r.points, r.note, r.status, r.created_at
  from public.malus_reports r
  where r.target_id = auth.uid()
  order by r.created_at desc, r.id desc;
$$;

revoke execute on function public.my_malus() from public, anon;
grant execute on function public.my_malus() to authenticated;

-- my_malus_penalties(): le penalita' dell'invitato (segnalazione respinta / contestazione respinta),
-- senza mai esporre l'altra parte.
create function public.my_malus_penalties()
returns table (id bigint, title text, points int, reason text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select pe.id, r.title, pe.points, pe.reason, pe.created_at
  from public.malus_penalties pe
  join public.malus_reports r on r.id = pe.report_id
  where pe.user_id = auth.uid()
  order by pe.created_at desc, pe.id desc;
$$;

revoke execute on function public.my_malus_penalties() from public, anon;
grant execute on function public.my_malus_penalties() to authenticated;

-- leaderboard(): ridefinita da 0023, stessa firma; punti = missioni + bonus - malus - penalita'.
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
  ),
  malus_totals as (
    select x.uid, sum(x.pts) as pts
    from (
      select r.target_id as uid, r.points as pts
      from public.malus_reports r
      where r.status <> 'annulled'
      union all
      select pe.user_id, pe.points from public.malus_penalties pe
    ) x
    group by x.uid
  )
  select p.id, p.display_name, p.nickname, p.avatar_path,
         (coalesce(mt.pts, 0) + coalesce(bt.pts, 0) - coalesce(xt.pts, 0))::int,
         coalesce(mt.done, 0)::int
  from public.profiles p
  left join mission_totals mt on mt.uid = p.id
  left join bonus_totals bt on bt.uid = p.id
  left join malus_totals xt on xt.uid = p.id
  where not p.is_host and p.role = 'guest'
  order by 5 desc, p.display_name asc;
end;
$$;

revoke execute on function public.leaderboard() from public, anon;
grant execute on function public.leaderboard() to authenticated;

-- my_points(): ridefinita da 0023, stessa firma; punti = missioni + bonus - malus - penalita'.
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
    - coalesce((select sum(r.points) from public.malus_reports r
                where r.target_id = auth.uid() and r.status <> 'annulled'), 0)
    - coalesce((select sum(pe.points) from public.malus_penalties pe where pe.user_id = auth.uid()), 0)
  )::int;
$$;

revoke execute on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

-- reset_evening(): ridefinita da 0023; cancella anche segnalazioni e penalita' (il catalogo resta).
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
  delete from public.malus_penalties where true;
  delete from public.malus_reports where true;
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

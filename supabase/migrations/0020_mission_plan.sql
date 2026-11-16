-- Piano missioni: l'host pianifica ora e destinatario di ogni missione; il motore (release_due_plan)
-- rilascia le righe all'orario previsto, solo in fase 'missions'.

-- Modalita' destinatari sulla missione.
alter table public.missions
  add column recipients text not null default 'normal' check (recipients in ('normal', 'all', 'random')),
  add column random_count int null,
  add column suggested_at timestamptz null,
  add constraint missions_random_count check (recipients <> 'random' or coalesce(random_count, 0) > 0);

-- conversion:begin
-- Le missioni delle vecchie ondate diventano modalita' destinatari + orario suggerito.
-- (waves e wave_id restano per storico, ma nessuno li legge piu'.)
update public.missions m
set recipients = w.target_mode,
    random_count = case when w.target_mode = 'random' then w.target_count end,
    suggested_at = w.scheduled_at
from public.waves w
where m.wave_id = w.id;
-- conversion:end

-- Finestra e stato del piano.
alter table public.event_settings
  add column plan_window_start timestamptz null,
  add column plan_window_end timestamptz null,
  add column plan_generated_at timestamptz null,
  add column plan_stale boolean not null default false;

-- Piano: solo host.
create table public.mission_plan (
  id bigint generated always as identity primary key,
  mission_id bigint null references public.missions (id) on delete set null,
  target text not null check (target in ('user', 'group', 'all', 'random')),
  user_id uuid null references public.profiles (id) on delete set null,
  group_id bigint null references public.groups (id) on delete set null,
  random_count int null,
  planned_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned', 'waiting', 'released', 'cancelled')),
  released_at timestamptz null,
  created_at timestamptz default now()
);
create index mission_plan_due_idx on public.mission_plan (planned_at, id)
  where status in ('planned', 'waiting');

alter table public.mission_plan enable row level security;
create policy mission_plan_host_all on public.mission_plan for all to authenticated
  using (public.is_host()) with check (public.is_host());
revoke all on public.mission_plan from anon;

-- Piano non aggiornato: solo se esiste un piano e nessuna riga e' ancora partita.
create or replace function private.mark_plan_stale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.event_settings
  set plan_stale = true
  where id = 1
    and plan_generated_at is not null
    and not exists (select 1 from public.mission_plan where status = 'released');
  return null;
end;
$$;

drop trigger if exists missions_mark_plan_stale on public.missions;
create trigger missions_mark_plan_stale
  after insert or update or delete on public.missions
  for each statement execute function private.mark_plan_stale();

drop trigger if exists mission_audience_mark_plan_stale on public.mission_audience;
create trigger mission_audience_mark_plan_stale
  after insert or update or delete on public.mission_audience
  for each statement execute function private.mark_plan_stale();

create or replace function private.mark_plan_stale_settings()
returns trigger
language plpgsql
as $$
begin
  if new.plan_generated_at is not null
     and not exists (select 1 from public.mission_plan where status = 'released') then
    new.plan_stale := true;
  end if;
  return new;
end;
$$;

drop trigger if exists event_settings_mark_plan_stale on public.event_settings;
create trigger event_settings_mark_plan_stale
  before update of individual_per_player, group_size on public.event_settings
  for each row
  when (old.individual_per_player is distinct from new.individual_per_player
        or old.group_size is distinct from new.group_size)
  execute function private.mark_plan_stale_settings();

-- Motore: STUB (il corpo vero arriva in 0021_release_plan.sql).
create or replace function public.release_due_plan(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  return 0;
end;
$$;
revoke execute on function public.release_due_plan(timestamptz) from public, anon, authenticated;
grant execute on function public.release_due_plan(timestamptz) to service_role;

-- reset_evening(): ridefinita da 0019; cancella anche il piano e la fascia.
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

-- Cron: il piano sostituisce le ondate.
create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'release-due-waves') then
    perform cron.unschedule('release-due-waves');
  end if;
  if exists (select 1 from cron.job where jobname = 'release-due-plan') then
    perform cron.unschedule('release-due-plan');
  end if;
  perform cron.schedule('release-due-plan', '* * * * *', 'select public.release_due_plan()');
end;
$$;

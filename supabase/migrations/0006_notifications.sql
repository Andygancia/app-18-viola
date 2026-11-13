-- In-app and push notifications.
-- Notifications are born in the database (one row per recipient). From there:
--   * Realtime delivers the in-app alert (RLS: each guest sees only their own rows);
--   * an AFTER INSERT trigger calls the Next.js route /api/push/dispatch through pg_net,
--     which sends the web push. If the Vault secrets are missing the trigger does nothing.

create extension if not exists pg_net;

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'missions_started', 'wave_released', 'specific_mission',
    'expiry_reminder', 'submission_reviewed', 'leaderboard_revealed')),
  title text not null,
  body text not null,
  url text not null default '/home',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Guests may only touch read_at; rows are inserted by triggers / the service role.
revoke insert, update, delete on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
-- Rows are written by server actions with the service role: no insert policy.
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

alter table public.assignments add column reminded_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- One notification per distinct recipient, hosts excluded. Returns the inserted count.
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
  where p.id in (select distinct u from unnest(p_user_ids) as u) and not p.is_host;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.notify_users(uuid[], text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.notify_users(uuid[], text, text, text, text) to service_role;

-- Push delivery: never allowed to make the notification insert fail.
create or replace function public.dispatch_push_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'app_url';
    select decrypted_secret into v_secret
      from vault.decrypted_secrets where name = 'push_dispatch_secret';
    if v_url is null or v_secret is null then
      return new;
    end if;
    perform net.http_post(
      url := v_url || '/api/push/dispatch',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || v_secret,
        'Content-Type', 'application/json'),
      body := jsonb_build_object('notificationId', new.id));
  exception when others then
    raise warning 'push dispatch failed: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists dispatch_push_notification on public.notifications;
create trigger dispatch_push_notification
  after insert on public.notifications
  for each row execute function public.dispatch_push_notification();

-- Phase -> missions and leaderboard reveal.
create or replace function public.notify_event_settings_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  players uuid[];
begin
  players := array(select id from public.profiles where not is_host);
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

drop trigger if exists notify_event_settings_change on public.event_settings;
create trigger notify_event_settings_change
  after update on public.event_settings
  for each row execute function public.notify_event_settings_change();

-- Specific mission assigned while the missions phase is running.
create or replace function public.notify_specific_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
begin
  if new.user_id is null then
    return new;
  end if;
  if (select phase from public.event_settings where id = 1) <> 'missions' then
    return new;
  end if;
  select kind, title into m from public.missions where id = new.mission_id;
  if m.kind = 'specific' then
    perform public.notify_users(array[new.user_id], 'specific_mission',
      'Una missione solo per te', m.title);
  end if;
  return new;
end;
$$;

drop trigger if exists notify_specific_assignment on public.assignments;
create trigger notify_specific_assignment
  after insert on public.assignments
  for each row execute function public.notify_specific_assignment();

-- Review result: only when the status really changes to approved/rejected
-- (inserts, i.e. auto-approve, never notify).
create or replace function public.notify_submission_reviewed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a record;
  m record;
  recipients uuid[];
begin
  if new.status is not distinct from old.status or new.status not in ('approved', 'rejected') then
    return new;
  end if;
  select user_id, group_id, mission_id into a from public.assignments where id = new.assignment_id;
  select title into m from public.missions where id = a.mission_id;
  if a.user_id is not null then
    recipients := array[a.user_id];
  else
    recipients := array(select user_id from public.group_members where group_id = a.group_id);
  end if;
  if new.status = 'approved' then
    perform public.notify_users(recipients, 'submission_reviewed', 'Missione approvata ✓', m.title);
  else
    perform public.notify_users(recipients, 'submission_reviewed', 'Prova rifiutata',
      m.title || ' – puoi riprovare');
  end if;
  return new;
end;
$$;

drop trigger if exists notify_submission_reviewed on public.submissions;
create trigger notify_submission_reviewed
  after update of status on public.submissions
  for each row execute function public.notify_submission_reviewed();

-- Redefined from 0004: same behaviour, plus one notification per recipient per wave.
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
    on conflict do nothing
    returning user_id
  )
  select count(*), coalesce(array_agg(user_id), '{}') into n, got from ins;
  created := created + n;
  recipients := got;

  with ins as (
    insert into public.assignments (mission_id, group_id)
    select m.id, g
    from public.missions m, unnest(group_ids) as g
    where m.wave_id = p_wave_id and m.active and m.kind = 'group'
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

-- 5 minutes to the deadline, once per assignment.
create or replace function public.send_expiry_reminders()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  a record;
  recipients uuid[];
  total int := 0;
begin
  if (select phase from public.event_settings where id = 1) <> 'missions' then
    return 0;
  end if;
  for a in
    select asg.id, asg.user_id, asg.group_id, m.title
    from public.assignments asg
    join public.missions m on m.id = asg.mission_id
    where m.active
      and asg.expires_at > now()
      and asg.expires_at <= now() + interval '5 minutes'
      and asg.reminded_at is null
      -- skip short missions: a 5-minute warning would fire right at release
      and asg.expires_at - asg.released_at > interval '5 minutes'
      and not exists (
        select 1 from public.submissions s
        where s.assignment_id = asg.id and s.status in ('pending', 'approved'))
    for update of asg skip locked
  loop
    update public.assignments set reminded_at = now() where id = a.id;
    if a.user_id is not null then
      recipients := array[a.user_id];
    else
      recipients := array(select user_id from public.group_members where group_id = a.group_id);
    end if;
    total := total + public.notify_users(recipients, 'expiry_reminder', 'Mancano 5 minuti!', a.title);
  end loop;
  return total;
end;
$$;

revoke execute on function public.send_expiry_reminders() from public, anon, authenticated;
grant execute on function public.send_expiry_reminders() to service_role;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-expiry-reminders') then
    perform cron.unschedule('send-expiry-reminders');
  end if;
  perform cron.schedule('send-expiry-reminders', '* * * * *', 'select public.send_expiry_reminders()');
end;
$$;

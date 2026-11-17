-- Duello: correzioni della revisione finale.
--
-- Invariante dei duelli: l'auto-approvazione (set_submission_status) dipende da missions.kind = 'duel';
-- guardia e punteggio dipendono da assignments.duel_id. Solo release_duel_row crea assegnazioni
-- di duello e imposta sempre duel_id.

-- F1: set_mission_audience() (da 0016) accetta anche le missioni duello.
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
    where id = p_mission_id and kind in ('individual', 'group', 'duel');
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

-- F2: chi ha perso un duello non riceve il promemoria "Mancano 5 minuti!".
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
      -- a duel already won by the opponent is closed: nothing left to send
      and (asg.duel_id is null or private.duel_winner(asg.duel_id) is null)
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

-- F3: duel_status() resta valida se l'avversario viene eliminato (left join: nome e id null).
create or replace function public.duel_status()
returns table (assignment_id bigint, user_id uuid, opponent_id uuid, opponent_name text, outcome text)
language sql
stable
security definer
set search_path = public
as $$
  select a.id,
         a.user_id,
         o.user_id,
         (select coalesce(p.nickname, p.display_name) from public.profiles p where p.id = o.user_id),
         case
           when private.duel_winner(a.duel_id) is null then 'open'
           when private.duel_winner(a.duel_id) = a.id then 'won'
           else 'lost'
         end
  from public.assignments a
  left join public.assignments o on o.duel_id = a.duel_id and o.id <> a.id
  where a.duel_id is not null
    and (
      public.is_host()
      or auth.role() = 'service_role'
      or (a.user_id = auth.uid() and public.current_phase() <> 'arrival')
    );
$$;

revoke all on function public.duel_status() from public, anon;
grant execute on function public.duel_status() to authenticated, service_role;

-- F7: la guardia agisce solo sulle proprie assegnazioni, prima di prendere il lock
-- (le RLS rifiutano comunque gli inserimenti altrui).
create or replace function private.guard_duel_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  d bigint;
begin
  if not private.is_my_assignment(new.assignment_id) then
    return new;
  end if;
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

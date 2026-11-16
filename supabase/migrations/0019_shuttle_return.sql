-- Navetta: modalita automatica con orario di ritorno impostato dall'host.
alter table public.event_settings drop constraint event_settings_shuttle_trip_check;
alter table public.event_settings
  add constraint event_settings_shuttle_trip_check check (shuttle_trip in ('auto', 'none', 'out', 'back')),
  alter column shuttle_trip set default 'auto',
  add column shuttle_return_at timestamptz null;

update public.event_settings set shuttle_trip = 'auto' where shuttle_trip = 'none';

-- reset_evening(): ridefinita da 0018; riporta la navetta in automatico senza orario.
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
  update public.event_settings set phase = 'arrival', leaderboard_visible = false, shuttle_trip = 'auto', shuttle_return_at = null where id = 1;
  update public.profiles set shuttle_out = false, shuttle_back = false, back_boarded_at = null
    where shuttle_out or shuttle_back or back_boarded_at is not null;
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

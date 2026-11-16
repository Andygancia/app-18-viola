-- Navetta: andata/ritorno per invitato e viaggio in corso scelto dall'host.
alter table public.profiles
  add column shuttle_out boolean not null default false,
  add column shuttle_back boolean not null default false,
  add column back_boarded_at timestamptz null;

alter table public.event_settings
  add column shuttle_trip text not null default 'none'
    constraint event_settings_shuttle_trip_check check (shuttle_trip in ('none', 'out', 'back'));

-- 0010 concede select per colonna: le nuove colonne vanno aggiunte. Nessun grant di update:
-- scrive solo il service role (server action).
grant select (shuttle_out, shuttle_back, back_boarded_at) on public.profiles to authenticated;

-- reset_evening(): ridefinita da 0017; azzera anche la navetta.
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
  update public.event_settings set phase = 'arrival', leaderboard_visible = false, shuttle_trip = 'none' where id = 1;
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

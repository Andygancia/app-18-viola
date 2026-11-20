-- Piano punti equi: punti per riga di piano, livello di bilanciamento, punti "balance".

alter table public.mission_plan add column points int null;
update public.mission_plan mp set points = m.points from public.missions m
  where mp.mission_id = m.id and mp.target = 'user';

alter table public.event_settings add column plan_points_level int null;

alter table public.bonus_points add column kind text not null default 'bonus' check (kind in ('bonus', 'balance'));
alter table public.bonus_points drop constraint bonus_points_points_check;
alter table public.bonus_points add constraint bonus_points_points_check
  check (points >= 1 and (kind = 'balance' or points <= 1000));

-- reset_evening(): ridefinita da 0028; azzera anche plan_points_level.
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
    plan_window_start = null, plan_window_end = null, plan_generated_at = null, plan_stale = false,
    plan_points_level = null where id = 1;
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

-- balance_points(): crediti dovuti ai presenti sotto il massimo dei punti pianificati.
create or replace function public.balance_points(p_apply boolean)
returns table (user_id uuid, points int)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  r record;
begin
  if p_apply then
    -- Serializza i click concorrenti; l'accredito vale solo a serata finita.
    if (select phase from public.event_settings where id = 1 for update) <> 'finished' then
      raise exception 'wrong_phase';
    end if;
  end if;

  for r in
    with present as (
      select p.id as uid from public.profiles p
      where p.role = 'guest' and not p.is_host and p.disabled_at is null and p.checked_in_at is not null
    ),
    totals as (
      select pr.uid,
             coalesce((select sum(coalesce(mp.points, 0)) from public.mission_plan mp
                       where mp.target = 'user' and mp.status <> 'cancelled' and mp.mission_id is not null
                         and mp.user_id = pr.uid), 0) as t,
             coalesce((select sum(b.points) from public.bonus_points b
                       where b.user_id = pr.uid and b.kind = 'balance'), 0) as bal
      from present pr
    ),
    mx as (select coalesce(max(t), 0) as m from totals)
    select t.uid, (mx.m - t.t - t.bal)::int as due
    from totals t, mx
    where mx.m - t.t - t.bal > 0
    order by t.uid
  loop
    if p_apply then
      insert into public.bonus_points (user_id, points, kind) values (r.uid, r.due, 'balance');
      perform public.notify_users(array[r.uid], 'bonus', 'BILANCIAMENTO', '+' || r.due || ' punti');
    end if;
    user_id := r.uid;
    points := r.due;
    return next;
  end loop;
end;
$$;

revoke execute on function public.balance_points(boolean) from public, anon, authenticated;
grant execute on function public.balance_points(boolean) to service_role;

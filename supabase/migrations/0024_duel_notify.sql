-- Duello: notifiche di esito (vinto / perso / riaperto) e stato per gli invitati.

-- Nuovo tipo di notifica (elenco completo da 0017 + 'duel').
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'missions_started', 'wave_released', 'specific_mission',
  'expiry_reminder', 'submission_reviewed', 'leaderboard_revealed', 'bonus', 'duel'));

-- Dopo ogni cambio di prova di un duello ricalcola il vincitore e avvisa solo se e' cambiato.
-- Il lock sulla riga del duello serializza i trigger concorrenti della stessa coppia.
create function private.notify_duel_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  aid bigint;
  d bigint;
  cur_notified bigint;
  w bigint;
  m_title text;
  m_points int;
  mid bigint;
  winner_user uuid;
  other_user uuid;
  other_expires timestamptz;
  winner_name text;
  t text;
  affected bigint;
begin
  if tg_op = 'DELETE' then
    affected := old.assignment_id;
  else
    affected := new.assignment_id;
  end if;
  select a.duel_id into d from public.assignments a where a.id = affected;
  if d is null then
    return null;
  end if;

  select du.notified_winner, du.mission_id into cur_notified, mid
  from public.duels du where du.id = d for update;
  if not found then
    return null;
  end if;

  w := private.duel_winner(d);
  if w is not distinct from cur_notified then
    return null;
  end if;

  select m.title, m.points into m_title, m_points from public.missions m where m.id = mid;
  t := coalesce(nullif(btrim(m_title), ''), 'Duello');

  if w is not null then
    select a.user_id into winner_user from public.assignments a where a.id = w;
    select a.user_id into other_user from public.assignments a where a.duel_id = d and a.id <> w limit 1;
    select coalesce(p.nickname, p.display_name) into winner_name from public.profiles p where p.id = winner_user;
    perform public.notify_users(array[winner_user], 'duel', 'Hai vinto il duello!',
      '+' || m_points || ' punti · ' || t, '/missioni');
    if other_user is not null then
      perform public.notify_users(array[other_user], 'duel', 'Duello perso',
        winner_name || ' è stato più veloce · ' || t, '/missioni');
    end if;
  else
    -- Riaperto: avvisa solo l'altro (chi ha la prova rifiutata/eliminata ha gia' l'avviso di rifiuto).
    select a.user_id, a.expires_at into other_user, other_expires
    from public.assignments a where a.duel_id = d and a.id <> affected limit 1;
    if other_user is not null and (other_expires is null or other_expires > now()) then
      perform public.notify_users(array[other_user], 'duel', 'Duello riaperto',
        'Puoi ancora vincere · ' || t, '/missioni');
    end if;
  end if;

  update public.duels set notified_winner = w where id = d;
  return null;
end;
$$;

revoke all on function private.notify_duel_change() from public, anon, authenticated;

create trigger notify_duel_change
  after insert or update of status or delete on public.submissions
  for each row execute function private.notify_duel_change();

-- Stato dei duelli: ogni invitato vede solo il proprio esito e il nome dell'avversario.
create function public.duel_status()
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
  join public.assignments o on o.duel_id = a.duel_id and o.id <> a.id
  where a.duel_id is not null
    and (
      public.is_host()
      or auth.role() = 'service_role'
      or (a.user_id = auth.uid() and public.current_phase() <> 'arrival')
    );
$$;

revoke all on function public.duel_status() from public, anon;
grant execute on function public.duel_status() to authenticated, service_role;

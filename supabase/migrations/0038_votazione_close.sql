-- /votazione: voti, chiusura (al completo, a tempo, pigra), pareggio deciso dall'host, testi dell'esito.

-- Titolo della missione senza il token, per le notifiche (body e' NOT NULL: ripiego 'Missione').
create or replace function private.vote_title(p_title text)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(nullif(btrim(regexp_replace(
    regexp_replace(coalesce(p_title, ''), '/votazione', '', 'gi'), '\s+', ' ', 'g')), ''), 'Missione');
$$;

revoke all on function private.vote_title(text) from public, anon, authenticated;

-- Chiusura del voto (ridefinita da 0037): conta i voti ('skip' non conta) e decide la prova.
-- Normale: count_a = Si', count_b = No. Duello: count_a = voti per chi ha premuto,
-- count_b = voti per l'avversario. Pareggio o nessun voto: le prove restano in attesa dell'host.
create or replace function private.close_poll(p_poll bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.polls%rowtype;
  a public.assignments%rowtype;
  n_a int;
  n_b int;
  win bigint;
  lose bigint;
  involved uuid[];
  m_title text;
begin
  select * into p from public.polls where id = p_poll for update;
  if not found or p.closed_at is not null then
    return;
  end if;
  select * into a from public.assignments where id = p.assignment_id;

  if a.duel_id is not null then
    select count(*) filter (where v.answer = 'pick' and v.pick_assignment_id = p.assignment_id),
           count(*) filter (where v.answer = 'pick' and v.pick_assignment_id = p.other_assignment_id)
      into n_a, n_b
    from public.votes v where v.poll_id = p_poll;
    if n_a > n_b then
      win := p.assignment_id;
      lose := p.other_assignment_id;
    elsif n_b > n_a then
      win := p.other_assignment_id;
      lose := p.assignment_id;
    end if;
  else
    select count(*) filter (where v.answer = 'yes'), count(*) filter (where v.answer = 'no')
      into n_a, n_b
    from public.votes v where v.poll_id = p_poll;
    if n_a > n_b then
      win := p.assignment_id;
    elsif n_b > n_a then
      lose := p.assignment_id;
    end if;
  end if;

  update public.polls set closed_at = now(), count_a = n_a, count_b = n_b where id = p_poll;

  -- Solo le prove ancora 'voting': non si sovrascrive una decisione presa nel frattempo.
  if win is null and lose is null then
    update public.submissions set status = 'pending', reviewed_at = null
    where status = 'voting' and assignment_id in (p.assignment_id, p.other_assignment_id);

    if a.group_id is not null then
      involved := array(select gm.user_id from public.group_members gm where gm.group_id = a.group_id);
    else
      involved := array[a.user_id];
    end if;
    if p.other_assignment_id is not null then
      involved := involved || (select o.user_id from public.assignments o where o.id = p.other_assignment_id);
    end if;
    involved := array_remove(involved, null);
    select m.title into m_title from public.missions m where m.id = a.mission_id;
    perform public.notify_users(involved, 'submission_reviewed', 'Pareggio',
      private.vote_title(m_title) || ' – decide l''host');
    return;
  end if;

  if lose is not null then
    update public.submissions set status = 'rejected', reviewed_at = now()
    where status = 'voting' and assignment_id = lose;
  end if;
  if win is not null then
    update public.submissions set status = 'approved', reviewed_at = now()
    where status = 'voting' and assignment_id = win;
  end if;
  -- Duello senza avversario (assegnazione eliminata): nessun altro da rifiutare.
end;
$$;

revoke all on function private.close_poll(bigint) from public, anon, authenticated;

-- Voto di un avente diritto. Esiti: 'ok' | 'closed' | 'not_voter' | 'already' | 'invalid'.
-- Normale: 'yes' | 'no' | 'skip'. Duello: 'pick' (p_pick = una delle due assegnazioni) | 'skip'.
-- Se hanno risposto tutti gli aventi diritto, il voto si chiude subito.
create or replace function public.cast_vote(p_poll bigint, p_answer text, p_pick bigint default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.polls%rowtype;
  is_duel boolean;
begin
  -- Lock sul voto: due ultimi voti concorrenti non devono lasciarlo aperto.
  select * into p from public.polls where id = p_poll for update;
  if not found
     or not exists (select 1 from public.poll_voters pv where pv.poll_id = p_poll and pv.user_id = auth.uid()) then
    return 'not_voter';
  end if;
  if p.closed_at is not null then
    return 'closed';
  end if;
  if p.closes_at <= now() then
    perform private.close_poll(p_poll);
    return 'closed';
  end if;
  if exists (select 1 from public.votes v where v.poll_id = p_poll and v.voter_id = auth.uid()) then
    return 'already';
  end if;

  select a.duel_id is not null into is_duel from public.assignments a where a.id = p.assignment_id;
  if is_duel then
    if not (p_answer = 'skip'
            or (p_answer = 'pick' and p_pick is not null
                and p_pick in (p.assignment_id, p.other_assignment_id))) then
      return 'invalid';
    end if;
  elsif p_answer is null or p_answer not in ('yes', 'no', 'skip') then
    return 'invalid';
  end if;

  insert into public.votes (poll_id, voter_id, answer, pick_assignment_id)
    values (p_poll, auth.uid(), p_answer, case when p_answer = 'pick' then p_pick end);

  if not exists (
    select 1 from public.poll_voters pv
    where pv.poll_id = p_poll
      and not exists (select 1 from public.votes v where v.poll_id = p_poll and v.voter_id = pv.user_id)
  ) then
    perform private.close_poll(p_poll);
  end if;
  return 'ok';
end;
$$;

revoke all on function public.cast_vote(bigint, text, bigint) from public, anon;
grant execute on function public.cast_vote(bigint, text, bigint) to authenticated;

-- Chiude i voti scaduti (anche dopo la fine della fase missioni: il risultato vale). Cron ogni minuto.
create or replace function public.close_due_polls()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  total int := 0;
begin
  for r in
    select id from public.polls
    where closed_at is null and closes_at <= now()
    order by id
    for update skip locked
  loop
    perform private.close_poll(r.id);
    total := total + 1;
  end loop;
  return total;
end;
$$;

revoke all on function public.close_due_polls() from public, anon, authenticated;
grant execute on function public.close_due_polls() to service_role;

create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'close-due-polls') then
    perform cron.unschedule('close-due-polls');
  end if;
  perform cron.schedule('close-due-polls', '* * * * *', 'select public.close_due_polls()');
end;
$$;

-- Voti aperti a cui il chiamante deve ancora rispondere. Prima chiude quelli scaduti
-- (chiusura pigra: volatile, non stable). Titolo e descrizione grezzi: i comandi li risolve l'app.
create or replace function public.open_votes()
returns table (
  poll_id bigint, is_duel boolean, mission_title text, mission_description text, subject_name text,
  a_assignment bigint, a_name text, b_assignment bigint, b_name text,
  random_person_name text, random_group_name text, closes_at timestamptz)
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  perform public.close_due_polls();
  return query
  select p.id,
         a.duel_id is not null,
         m.title,
         m.description,
         case when a.group_id is not null then
           (select coalesce(nullif(btrim(g.name), ''), 'Squadra ' || g.id) from public.groups g where g.id = a.group_id)
         else
           (select coalesce(pr.nickname, pr.display_name) from public.profiles pr where pr.id = a.user_id)
         end,
         a.id,
         (select coalesce(pr.nickname, pr.display_name) from public.profiles pr where pr.id = a.user_id),
         o.id,
         (select coalesce(pr.nickname, pr.display_name) from public.profiles pr where pr.id = o.user_id),
         (select coalesce(pr.nickname, pr.display_name) from public.profiles pr where pr.id = a.random_person_id),
         (select coalesce(nullif(btrim(g.name), ''), 'Squadra ' || g.id) from public.groups g where g.id = a.random_group_id),
         p.closes_at
  from public.polls p
  join public.poll_voters pv on pv.poll_id = p.id and pv.user_id = auth.uid()
  join public.assignments a on a.id = p.assignment_id
  join public.missions m on m.id = a.mission_id
  left join public.assignments o on o.id = p.other_assignment_id
  where p.closed_at is null
    and p.closes_at > now()
    and not exists (select 1 from public.votes v where v.poll_id = p.id and v.voter_id = auth.uid())
  order by p.created_at, p.id;
end;
$$;

revoke all on function public.open_votes() from public, anon;
grant execute on function public.open_votes() to authenticated;

-- Pareggio di un duello col voto: l'host sceglie il vincitore. false se il voto e' ancora aperto,
-- se il vincitore non e' della coppia o se le due prove non sono piu' entrambe in attesa.
create or replace function public.decide_duel_vote(p_poll bigint, p_winner bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.polls%rowtype;
  lose bigint;
begin
  if not public.is_host() then
    raise exception 'not_host';
  end if;
  select * into p from public.polls where id = p_poll for update;
  if not found or p.closed_at is null or p.other_assignment_id is null then
    return false;
  end if;
  if p_winner = p.assignment_id then
    lose := p.other_assignment_id;
  elsif p_winner = p.other_assignment_id then
    lose := p.assignment_id;
  else
    return false;
  end if;
  if (select count(*) from public.submissions s
      where s.assignment_id in (p_winner, lose) and s.status = 'pending') <> 2 then
    return false;
  end if;
  update public.submissions set status = 'rejected', reviewed_at = now()
  where assignment_id = lose and status = 'pending';
  update public.submissions set status = 'approved', reviewed_at = now()
  where assignment_id = p_winner and status = 'pending';
  return true;
end;
$$;

revoke all on function public.decide_duel_vote(bigint, bigint) from public, anon;
grant execute on function public.decide_duel_vote(bigint, bigint) to authenticated;

-- notify_submission_reviewed(): ridefinita da 0006; le missioni col voto hanno i loro testi.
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
  host_decided boolean;
begin
  if new.status is not distinct from old.status or new.status not in ('approved', 'rejected') then
    return new;
  end if;
  select user_id, group_id, mission_id, duel_id into a from public.assignments where id = new.assignment_id;
  select title, vote into m from public.missions where id = a.mission_id;
  if a.user_id is not null then
    recipients := array[a.user_id];
  else
    recipients := array(select user_id from public.group_members where group_id = a.group_id);
  end if;
  if coalesce(m.vote, false) then
    -- Pareggio (o nessun voto) di una missione normale: ha deciso l'host, non il pubblico.
    host_decided := a.duel_id is null and exists (
      select 1 from public.polls p
      where p.assignment_id = new.assignment_id
        and p.closed_at is not null and p.count_a = p.count_b);
    perform public.notify_users(recipients, 'submission_reviewed',
      case
        when a.duel_id is not null and new.status = 'approved' then 'Hai vinto il duello! 🏆'
        when a.duel_id is not null then 'Duello perso'
        when host_decided and new.status = 'approved' then 'Missione approvata ✓'
        when host_decided then 'Missione non superata'
        when new.status = 'approved' then 'Il pubblico ha deciso: superata ✓'
        else 'Il pubblico ha deciso: non superata'
      end,
      private.vote_title(m.title));
    return new;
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

-- notify_duel_change(): ridefinita da 0024; i duelli col voto hanno gia' l'esito da
-- notify_submission_reviewed (e "e' stato piu' veloce" non vale per un voto).
create or replace function private.notify_duel_change()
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
  is_vote boolean;
begin
  if tg_op = 'DELETE' then
    affected := old.assignment_id;
  else
    affected := new.assignment_id;
  end if;
  select a.duel_id, m.vote into d, is_vote
  from public.assignments a join public.missions m on m.id = a.mission_id
  where a.id = affected;
  if d is null or coalesce(is_vote, false) then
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

-- send_expiry_reminders(): ridefinita da 0026; anche una prova 'voting' (voto aperto) conta come
-- prova attiva: niente "Mancano 5 minuti!" mentre gli altri votano.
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
        where s.assignment_id = asg.id and s.status in ('pending', 'approved', 'voting'))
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

-- start_vote(): ridefinita da 0037. Assegnazione non ancora rilasciata -> 'closed';
-- l'elenco dei coinvolti non contiene mai NULL (con un NULL "<> all" escluderebbe tutti i votanti).
create or replace function public.start_vote(p_assignment bigint)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.assignments%rowtype;
  m public.missions%rowtype;
  other_id bigint;
  other_user uuid;
  sub_id uuid;
  v_poll bigint;
  involved uuid[];
  voters uuid[];
begin
  select * into a from public.assignments where id = p_assignment;
  if not found or not private.is_my_assignment(p_assignment) then
    return 'not_yours';
  end if;
  if public.current_phase() is distinct from 'missions' then
    return 'closed';
  end if;
  if a.released_at is null or a.released_at > now() then
    return 'closed';
  end if;
  select * into m from public.missions where id = a.mission_id;
  if not m.active then
    return 'inactive';
  end if;
  if not m.vote then
    return 'not_vote';
  end if;
  if a.expires_at is not null and now() >= a.expires_at then
    return 'expired';
  end if;

  -- Serializza le pressioni concorrenti (nel duello sulla coppia, stessa chiave della guardia).
  if a.duel_id is not null then
    perform pg_advisory_xact_lock(hashtext('duel:' || a.duel_id));
    select o.id, o.user_id into other_id, other_user
    from public.assignments o where o.duel_id = a.duel_id and o.id <> a.id limit 1;
  else
    perform pg_advisory_xact_lock(hashtext('vote:' || p_assignment));
  end if;
  if exists (
    select 1 from public.submissions s
    where s.assignment_id = p_assignment
       or (other_id is not null and s.assignment_id = other_id)
  ) then
    return 'already';
  end if;

  -- Prove 'voting' (il trigger le accetta solo con questo flag, valido fino a fine transazione).
  perform set_config('vv.vote_start', 'on', true);
  insert into public.submissions (assignment_id, submitted_by, photo_path)
    values (p_assignment, auth.uid(), null)
    returning id into sub_id;
  if other_id is not null then
    insert into public.submissions (assignment_id, submitted_by, photo_path)
      values (other_id, other_user, null);
  end if;
  perform set_config('vv.vote_start', 'off', true);

  insert into public.polls (submission_id, assignment_id, other_assignment_id, closes_at)
    values (sub_id, p_assignment, other_id, now() + interval '2 minutes')
    returning id into v_poll;

  -- Coinvolti: il destinatario, tutta la squadra, o entrambi i duellanti.
  if a.group_id is not null then
    involved := array(select gm.user_id from public.group_members gm where gm.group_id = a.group_id);
  else
    involved := array[a.user_id];
  end if;
  if other_user is not null then
    involved := involved || other_user;
  end if;
  involved := array_remove(involved, null);

  -- Aventi diritto: invitati presenti e non partiti con la navetta del ritorno, esclusi i coinvolti.
  insert into public.poll_voters (poll_id, user_id)
    select v_poll, p.id from public.profiles p
    where private.plan_present(p.id)
      and p.back_boarded_at is null
      and p.id <> all (involved);

  voters := array(select pv.user_id from public.poll_voters pv where pv.poll_id = v_poll);
  if cardinality(voters) = 0 then
    perform private.close_poll(v_poll);
    return 'ok';
  end if;

  -- Il token non si mostra agli invitati.
  perform public.notify_users(voters, 'vote', 'Votazione!', private.vote_title(m.title));
  return 'ok';
end;
$$;

revoke all on function public.start_vote(bigint) from public, anon;
grant execute on function public.start_vote(bigint) to authenticated;

-- /votazione: l'esito della missione lo decidono gli altri invitati presenti, votando.
-- "Fatto! Fate votare" (start_vote) crea una prova senza foto in stato 'voting' e apre un voto
-- di 2 minuti. Alla chiusura (private.close_poll) la prova diventa approvata / rifiutata, o resta
-- in attesa dell'host in caso di pareggio. Esito definitivo: niente secondo tentativo.

-- Flag di voto derivato dal testo della missione (titolo o descrizione, maiuscole indifferenti).
alter table public.missions
  add column vote boolean generated always as (
    coalesce(title, '') ~* '/votazione' or coalesce(description, '') ~* '/votazione'
  ) stored;

-- Nuovo stato della prova: 'voting' (voto aperto). Conta come prova attiva dell'assegnazione.
alter table public.submissions drop constraint submissions_status_check;
alter table public.submissions add constraint submissions_status_check
  check (status in ('pending', 'approved', 'rejected', 'voting'));

drop index public.submissions_one_active_per_assignment;
create unique index submissions_one_active_per_assignment
  on public.submissions (assignment_id)
  where status in ('pending', 'approved', 'voting');

-- Voti aperti. count_a = Si' (normale) / voti per assignment_id (duello);
-- count_b = No / voti per other_assignment_id. Conteggi salvati alla chiusura.
create table public.polls (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.submissions (id) on delete cascade,
  assignment_id bigint not null references public.assignments (id) on delete cascade, -- chi ha premuto
  other_assignment_id bigint null references public.assignments (id) on delete cascade, -- avversario del duello
  closes_at timestamptz not null,
  closed_at timestamptz null,
  count_a int null,
  count_b int null,
  created_at timestamptz default now()
);

-- Aventi diritto al voto, fotografati all'apertura.
create table public.poll_voters (
  poll_id bigint references public.polls (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  primary key (poll_id, user_id)
);

-- Risposte. 'skip' = "Non ho visto": chiude la risposta ma non e' un voto.
create table public.votes (
  poll_id bigint references public.polls (id) on delete cascade,
  voter_id uuid references public.profiles (id) on delete cascade,
  answer text not null check (answer in ('yes', 'no', 'pick', 'skip')),
  pick_assignment_id bigint null,
  created_at timestamptz default now(),
  primary key (poll_id, voter_id)
);

-- Solo host: gli invitati passano dalle funzioni.
alter table public.polls enable row level security;
create policy polls_host_all on public.polls for all to authenticated
  using (public.is_host()) with check (public.is_host());
revoke all on public.polls from anon;

alter table public.poll_voters enable row level security;
create policy poll_voters_host_all on public.poll_voters for all to authenticated
  using (public.is_host()) with check (public.is_host());
revoke all on public.poll_voters from anon;

alter table public.votes enable row level security;
create policy votes_host_all on public.votes for all to authenticated
  using (public.is_host()) with check (public.is_host());
revoke all on public.votes from anon;

-- Nuovo tipo di notifica (elenco completo da 0028 + 'vote').
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'missions_started', 'wave_released', 'specific_mission',
  'expiry_reminder', 'submission_reviewed', 'leaderboard_revealed', 'bonus', 'duel',
  'malus', 'malus_reviewed', 'vote'));

-- set_submission_status(): ridefinita da 0027; le missioni col voto accettano prove solo da
-- start_vote (flag di transazione vv.vote_start), che nascono 'voting'.
create or replace function public.set_submission_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  auto boolean;
  is_vote boolean;
begin
  -- Ora di invio = ora di salvataggio sul server (decide il vincitore del duello): mai quella del client.
  new.created_at := now();
  select m.auto_approve or m.kind = 'duel', m.vote into auto, is_vote
  from public.assignments a
  join public.missions m on m.id = a.mission_id
  where a.id = new.assignment_id;
  if coalesce(is_vote, false) then
    if current_setting('vv.vote_start', true) = 'on' then
      new.status := 'voting';
      new.reviewed_at := null;
      return new;
    end if;
    raise exception 'vote_mission';
  end if;
  if coalesce(auto, false) then
    new.status := 'approved';
    new.reviewed_at := now();
  else
    new.status := 'pending';
    new.reviewed_at := null;
  end if;
  return new;
end;
$$;

-- Chiusura del voto. Provvisoria: chiude e lascia le prove in attesa dell'host.
-- (Ridefinita con il conteggio dei voti nella migrazione successiva.)
create or replace function private.close_poll(p_poll bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.polls%rowtype;
begin
  update public.polls set closed_at = now()
  where id = p_poll and closed_at is null
  returning * into p;
  if not found then
    return;
  end if;
  update public.submissions set status = 'pending'
  where status = 'voting'
    and assignment_id in (p.assignment_id, p.other_assignment_id);
end;
$$;

revoke all on function private.close_poll(bigint) from public, anon, authenticated;

-- "Fatto! Fate votare": apre il voto su un'assegnazione propria (anche di squadra).
-- Esiti: 'ok' | 'not_yours' | 'closed' (fase) | 'inactive' | 'not_vote' | 'expired' |
-- 'already' (esiste gia' una prova, di qualunque stato, sull'assegnazione o sulla coppia del duello).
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
  t text;
begin
  select * into a from public.assignments where id = p_assignment;
  if not found or not private.is_my_assignment(p_assignment) then
    return 'not_yours';
  end if;
  if public.current_phase() is distinct from 'missions' then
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
  t := btrim(regexp_replace(
    regexp_replace(coalesce(m.title, ''), '/votazione', '', 'gi'), '\s+', ' ', 'g'));
  perform public.notify_users(voters, 'vote', 'Votazione!', coalesce(nullif(t, ''), 'Missione'));
  return 'ok';
end;
$$;

revoke all on function public.start_vote(bigint) from public, anon;
grant execute on function public.start_vote(bigint) to authenticated;

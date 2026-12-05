-- Un account disattivato (profiles.disabled_at) non scrive piu': il token resta valido fino a 1 ora,
-- quindi il blocco sta nel database. Vero solo se esiste il profilo del chiamante e non e' disattivato.
create function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.disabled_at is null
  );
$$;

revoke all on function private.is_active_user() from public, anon;
grant execute on function private.is_active_user() to authenticated;

-- submissions_guest_insert (corpo di 0004)
drop policy if exists submissions_guest_insert on public.submissions;
create policy submissions_guest_insert on public.submissions for insert to authenticated
  with check (
    private.is_active_user()
    and submitted_by = auth.uid()
    and public.current_phase() = 'missions'
    and private.is_my_assignment(assignment_id)
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and (a.expires_at is null or now() < a.expires_at)
    )
  );

-- song_requests (0002)
drop policy if exists song_requests_own_insert on public.song_requests;
create policy song_requests_own_insert on public.song_requests for insert to authenticated
  with check (user_id = auth.uid() and private.is_active_user());
drop policy if exists song_requests_own_delete on public.song_requests;
create policy song_requests_own_delete on public.song_requests for delete to authenticated
  using (user_id = auth.uid() and private.is_active_user());

-- profiles_update_own (0002; 0035 non la ridefinisce)
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and private.is_active_user())
  with check (id = auth.uid() and is_host = false and private.is_active_user());

-- storage
drop policy if exists proofs_guest_insert on storage.objects;
create policy proofs_guest_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text
              and private.is_active_user());

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
              and private.is_active_user());
drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
         and private.is_active_user())
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
              and private.is_active_user());
drop policy if exists avatars_delete_own_or_host on storage.objects;
create policy avatars_delete_own_or_host on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and (((storage.foldername(name))[1] = auth.uid()::text and private.is_active_user())
              or public.is_host()));

-- contest_malus (0030): disattivato -> 'disabled'
create or replace function public.contest_malus(p_report bigint, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.malus_reports;
  note_clean text := nullif(btrim(p_note), '');
begin
  if not private.is_active_user() then
    raise exception 'disabled';
  end if;
  if public.current_phase() <> 'missions' then
    raise exception 'not_missions_phase';
  end if;
  if char_length(note_clean) > 200 then
    raise exception 'note_too_long';
  end if;
  select * into r from public.malus_reports
    where id = p_report and target_id = auth.uid() for update;
  if not found then
    raise exception 'not_found';
  end if;
  if r.status <> 'active' then
    raise exception 'not_contestable';
  end if;
  update public.malus_reports
    set status = 'contested', contested_at = now(), contest_note = note_clean
    where id = p_report;
end;
$$;

revoke execute on function public.contest_malus(bigint, text) from public, anon;
grant execute on function public.contest_malus(bigint, text) to authenticated;

-- cast_vote (0038): disattivato -> 'not_voter'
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
  if not private.is_active_user() then
    return 'not_voter';
  end if;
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

-- start_vote (0038): disattivato -> 'not_yours'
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
  if not private.is_active_user() then
    return 'not_yours';
  end if;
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

-- Motore del piano: release_due_plan() trasforma le righe scadute in assegnazioni vere + avvisi.
-- Regola d'oro: niente assegnazioni ne' avvisi se la fase non e' 'missions'.

-- 0020: niente scritture inutili quando il piano e' gia' segnato come non aggiornato.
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
    and not plan_stale
    and not exists (select 1 from public.mission_plan where status = 'released');
  return null;
end;
$$;

-- Presente e in gioco: invitato (non host, non accesso), non disabilitato, arrivato.
create or replace function private.plan_present(p_user uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user
      and p.role = 'guest' and not p.is_host
      and p.disabled_at is null and p.checked_in_at is not null);
$$;

-- Pubblico della missione per un invitato: 'all', 'except' (non in lista), 'only' (in lista).
create or replace function private.plan_user_allowed(p_mission bigint, p_user uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select case m.audience
    when 'except' then not exists (
      select 1 from public.mission_audience a where a.mission_id = m.id and a.user_id = p_user)
    when 'only' then exists (
      select 1 from public.mission_audience a where a.mission_id = m.id and a.user_id = p_user)
    else true
  end
  from public.missions m where m.id = p_mission;
$$;

-- Pubblico per una squadra: 'except' nessun membro in lista, 'only' almeno un membro in lista.
create or replace function private.plan_group_allowed(p_mission bigint, p_group bigint)
returns boolean
language sql
stable
set search_path = public
as $$
  select case m.audience
    when 'except' then not exists (
      select 1 from public.group_members gm
      join public.mission_audience a on a.user_id = gm.user_id and a.mission_id = m.id
      where gm.group_id = p_group)
    when 'only' then exists (
      select 1 from public.group_members gm
      join public.mission_audience a on a.user_id = gm.user_id and a.mission_id = m.id
      where gm.group_id = p_group)
    else true
  end
  from public.missions m where m.id = p_mission;
$$;

-- La squadra ha almeno un membro presente.
create or replace function private.plan_group_present(p_group bigint)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group and private.plan_present(gm.user_id));
$$;

revoke all on function private.plan_present(uuid) from public, anon, authenticated;
revoke all on function private.plan_user_allowed(bigint, uuid) from public, anon, authenticated;
revoke all on function private.plan_group_allowed(bigint, bigint) from public, anon, authenticated;
revoke all on function private.plan_group_present(bigint) from public, anon, authenticated;

-- Motore. Restituisce il numero di assegnazioni create.
--   righe 'user' speciali (destinatario attuale della missione) o di una lista "Solo": solo alla
--     loro persona, se presente; altrimenti
--     in attesa, annullate dopo la fine della fascia;
--   righe 'user' normali: alla persona se presente (e senza gia' la missione), altrimenti a un
--     altro presente adatto scelto a caso; nessuno: in attesa (mai annullate);
--   righe 'group': se la squadra ha un membro presente; altrimenti in attesa, annullate dopo la fascia;
--   righe 'all' / 'random': tutti i presenti adatti / N a caso (o le squadre, per missioni di squadra);
--     nessuno: in attesa;
--   missione eliminata o disattivata: annullata.
create or replace function public.release_due_plan(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_phase text;
  v_end timestamptz;
  r public.mission_plan%rowtype;
  m public.missions%rowtype;
  v_strict boolean;
  v_target uuid;
  v_users uuid[];
  v_groups bigint[];
  v_notify uuid[];
  v_limit int;
  v_n int;
  v_total int := 0;
begin
  -- Un motore alla volta (cron, avvio fase, ritardatari): il secondo aspetta e vede il lavoro del primo.
  perform pg_advisory_xact_lock(hashtext('public.release_due_plan'));

  -- Regola d'oro. FOR SHARE: un cambio di fase concorrente aspetta la fine di questo giro (e viceversa).
  select phase, plan_window_end into v_phase, v_end
  from public.event_settings where id = 1
  for share;
  if v_phase is distinct from 'missions' then
    return 0;
  end if;

  for r in
    select * from public.mission_plan
    where status in ('planned', 'waiting') and planned_at <= v_now
    order by planned_at, id
    for update skip locked
  loop
    m := null;
    if r.mission_id is not null then
      select * into m from public.missions where id = r.mission_id;
    end if;
    -- Missione eliminata/disattivata, o riga incoerente col tipo di missione.
    if m.id is null or not m.active
       or (r.target = 'user' and m.kind = 'group')
       or (r.target = 'group' and m.kind <> 'group')
       or (r.target in ('all', 'random') and m.kind = 'specific') then
      update public.mission_plan set status = 'cancelled' where id = r.id;
      continue;
    end if;

    v_users := '{}';
    v_groups := '{}';
    v_strict := false;

    if r.target = 'user' then
      v_strict := m.kind = 'specific' or m.audience = 'only';
      -- Speciale: sempre il destinatario attuale della missione (anche se cambiato dopo la generazione).
      v_target := case when m.kind = 'specific' then m.target_user_id else r.user_id end;
      if v_target is not null
         and private.plan_present(v_target)
         and private.plan_user_allowed(m.id, v_target)
         and (v_strict or not exists (
           select 1 from public.assignments a where a.mission_id = m.id and a.user_id = v_target)) then
        v_users := array[v_target];
      elsif not v_strict then
        v_users := array(
          select p.id from public.profiles p
          where private.plan_present(p.id)
            and private.plan_user_allowed(m.id, p.id)
            and not exists (
              select 1 from public.assignments a where a.mission_id = m.id and a.user_id = p.id)
          order by random()
          limit 1);
      end if;
    elsif r.target = 'group' then
      if r.group_id is not null and private.plan_group_present(r.group_id) then
        v_groups := array[r.group_id];
      end if;
      v_strict := true;
    else
      -- 'all': nessun limite (LIMIT NULL); 'random': N.
      v_limit := case when r.target = 'random'
                      then greatest(coalesce(r.random_count, m.random_count, 1), 1) end;
      if m.kind = 'group' then
        v_groups := array(
          select g.id from public.groups g
          where private.plan_group_present(g.id)
            and private.plan_group_allowed(m.id, g.id)
            and not exists (
              select 1 from public.assignments a where a.mission_id = m.id and a.group_id = g.id)
          order by random()
          limit v_limit);
      else
        v_users := array(
          select p.id from public.profiles p
          where private.plan_present(p.id)
            and private.plan_user_allowed(m.id, p.id)
            and not exists (
              select 1 from public.assignments a where a.mission_id = m.id and a.user_id = p.id)
          order by random()
          limit v_limit);
      end if;
    end if;

    -- Nessun destinatario: in attesa; speciali, "Solo" e squadre annullate a fascia finita.
    if cardinality(v_users) = 0 and cardinality(v_groups) = 0 then
      update public.mission_plan
      set status = case when v_strict and v_end is not null and v_now > v_end
                        then 'cancelled' else 'waiting' end
      where id = r.id;
      continue;
    end if;

    -- Rilascio: mai un doppione (vincoli unique (mission_id, user_id) / (mission_id, group_id)).
    if cardinality(v_users) > 0 then
      with ins as (
        insert into public.assignments (mission_id, user_id, released_at)
        select m.id, u, v_now from unnest(v_users) as u
        on conflict do nothing
        returning user_id
      )
      select count(*), coalesce(array_agg(user_id), '{}') into v_n, v_notify from ins;
    else
      with ins as (
        insert into public.assignments (mission_id, group_id, released_at)
        select m.id, g, v_now from unnest(v_groups) as g
        on conflict do nothing
        returning group_id
      )
      select count(*), coalesce(array_agg(group_id), '{}') into v_n, v_groups from ins;
      v_notify := array(select gm.user_id from public.group_members gm where gm.group_id = any (v_groups));
    end if;

    -- Riga normale il cui destinatario scelto aveva gia' la missione (corsa con un altro percorso):
    -- riprova al prossimo giro.
    if v_n = 0 and r.target = 'user' and not v_strict then
      update public.mission_plan set status = 'waiting' where id = r.id;
      continue;
    end if;

    update public.mission_plan
    set status = 'released',
        released_at = v_now,
        -- riga normale riassegnata: il piano mostra chi l'ha ricevuta davvero
        user_id = case when r.target = 'user' then v_users[1] else user_id end
    where id = r.id;
    v_total := v_total + v_n;

    -- Le speciali hanno gia' il loro avviso (trigger notify_specific_assignment).
    if m.kind <> 'specific' and cardinality(v_notify) > 0 then
      perform public.notify_users(v_notify, 'wave_released', 'Nuova missione!',
        coalesce(nullif(btrim(m.title), ''), 'Apri l''app per scoprirla.'), '/missioni');
    end if;
  end loop;

  return v_total;
end;
$$;

revoke execute on function public.release_due_plan(timestamptz) from public, anon, authenticated;
grant execute on function public.release_due_plan(timestamptz) to service_role;

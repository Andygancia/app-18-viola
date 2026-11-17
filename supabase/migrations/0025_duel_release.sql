-- Duello: il motore del piano rilascia le coppie. release_due_plan e' identica a 0022 salvo
-- il controllo di coerenza (righe 'duel' solo su missioni duello e viceversa) e il ramo duello
-- subito dopo, dentro il blocco per-riga (errore = riga ritentata al minuto dopo).

-- Rilascia una riga di piano di una missione duello. Restituisce le assegnazioni create.
--   'duel': la coppia indicata; un assente/non adatto/gia' con la missione viene sostituito da un
--           presente a caso (non con audience 'Solo');
--   'all' / 'random': i presenti adatti accoppiati a caso, l'ultimo dispari resta fuori
--           ('random': al massimo N coppie).
-- Nessuna coppia: in attesa, annullata a fascia finita.
create or replace function private.release_duel_row(p_row bigint, p_now timestamptz, p_end timestamptz)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.mission_plan%rowtype;
  m public.missions%rowtype;
  v_a uuid;
  v_b uuid;
  v_c uuid[];
  v_k int;
  v_i int;
  v_xs uuid[] := '{}';
  v_ys uuid[] := '{}';
  v_x uuid;
  v_y uuid;
  v_duel bigint;
  v_n int;
  v_total int := 0;
  v_xname text;
  v_yname text;
begin
  select * into r from public.mission_plan where id = p_row;
  select * into m from public.missions where id = r.mission_id;

  if r.target = 'duel' then
    if r.user_id is not null
       and private.plan_present(r.user_id)
       and private.plan_user_allowed(m.id, r.user_id)
       and not exists (select 1 from public.assignments a where a.mission_id = m.id and a.user_id = r.user_id) then
      v_a := r.user_id;
    end if;
    if r.user2_id is not null
       and r.user2_id is distinct from v_a
       and private.plan_present(r.user2_id)
       and private.plan_user_allowed(m.id, r.user2_id)
       and not exists (select 1 from public.assignments a where a.mission_id = m.id and a.user_id = r.user2_id) then
      v_b := r.user2_id;
    end if;
    if m.audience <> 'only' and (v_a is null or v_b is null) then
      v_c := array(
        select p.id from public.profiles p
        where private.plan_present(p.id)
          and private.plan_user_allowed(m.id, p.id)
          and p.id is distinct from v_a and p.id is distinct from v_b
          and not exists (select 1 from public.assignments a where a.mission_id = m.id and a.user_id = p.id)
        order by random()
        limit 2);
      if v_a is null and cardinality(v_c) > 0 then
        v_a := v_c[1];
        v_c := v_c[2:];
      end if;
      if v_b is null and cardinality(v_c) > 0 then
        v_b := v_c[1];
      end if;
    end if;
    if v_a is not null and v_b is not null then
      v_xs := array[v_a];
      v_ys := array[v_b];
    end if;
  else
    v_c := array(
      select p.id from public.profiles p
      where private.plan_present(p.id)
        and private.plan_user_allowed(m.id, p.id)
        and not exists (select 1 from public.assignments a where a.mission_id = m.id and a.user_id = p.id)
      order by random());
    v_k := coalesce(cardinality(v_c), 0) / 2;
    if r.target = 'random' then
      v_k := least(v_k, greatest(coalesce(r.random_count, m.random_count, 1), 1));
    end if;
    for v_i in 1 .. v_k loop
      v_xs := v_xs || v_c[2 * v_i - 1];
      v_ys := v_ys || v_c[2 * v_i];
    end loop;
  end if;

  if cardinality(v_xs) = 0 then
    update public.mission_plan
    set status = case when p_end is not null and p_now > p_end then 'cancelled' else 'waiting' end
    where id = r.id;
    return 0;
  end if;

  for v_i in 1 .. cardinality(v_xs) loop
    v_x := v_xs[v_i];
    v_y := v_ys[v_i];
    -- Sempre prima la coppia, poi le due assegnazioni con duel_id.
    insert into public.duels (mission_id) values (m.id) returning id into v_duel;
    insert into public.assignments (mission_id, user_id, released_at, duel_id)
    select m.id, u, p_now, v_duel from unnest(array[v_x, v_y]) as u
    on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n < 2 then
      raise exception 'duello riga %: assegnazioni create %', r.id, v_n;
    end if;
    select coalesce(nickname, display_name) into v_xname from public.profiles where id = v_x;
    select coalesce(nickname, display_name) into v_yname from public.profiles where id = v_y;
    perform public.notify_users(array[v_x], 'wave_released', 'Nuovo duello!',
      'Contro ' || v_yname || ': ' || m.title, '/missioni');
    perform public.notify_users(array[v_y], 'wave_released', 'Nuovo duello!',
      'Contro ' || v_xname || ': ' || m.title, '/missioni');
    v_total := v_total + 2;
  end loop;

  update public.mission_plan
  set status = 'released',
      released_at = p_now,
      user_id = case when r.target = 'duel' then v_a else user_id end,
      user2_id = case when r.target = 'duel' then v_b else user2_id end
  where id = r.id;

  return v_total;
end;
$$;

revoke execute on function private.release_duel_row(bigint, timestamptz, timestamptz) from public, anon, authenticated;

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
    -- Una riga alla volta: se fallisce, solo le sue modifiche tornano indietro (resta in
    -- programma / in attesa e riprova al prossimo giro) e le altre righe partono lo stesso.
    begin
      m := null;
      if r.mission_id is not null then
        select * into m from public.missions where id = r.mission_id;
      end if;
      -- Missione eliminata/disattivata, o riga incoerente col tipo di missione.
      if m.id is null or not m.active
         or (r.target = 'user' and m.kind = 'group')
         or (r.target = 'group' and m.kind <> 'group')
         or (r.target in ('all', 'random') and m.kind = 'specific')
         or (r.target = 'duel' and m.kind <> 'duel')
         or (m.kind = 'duel' and r.target in ('user', 'group')) then
        update public.mission_plan set status = 'cancelled' where id = r.id;
        continue;
      end if;

      -- Duello: coppie, gestite a parte.
      if m.kind = 'duel' then
        v_total := v_total + private.release_duel_row(r.id, v_now, v_end);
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

      -- Le speciali hanno gia' il loro avviso (trigger notify_specific_assignment).
      if m.kind <> 'specific' and cardinality(v_notify) > 0 then
        perform public.notify_users(v_notify, 'wave_released', 'Nuova missione!',
          coalesce(nullif(btrim(m.title), ''), 'Apri l''app per scoprirla.'), '/missioni');
      end if;
      -- Contata solo a riga finita: le variabili non tornano indietro con l'errore.
      v_total := v_total + v_n;
    exception when others then
      raise warning 'release_due_plan: riga % non rilasciata: % (%)', r.id, sqlerrm, sqlstate;
    end;
  end loop;

  return v_total;
end;
$$;

revoke execute on function public.release_due_plan(timestamptz) from public, anon, authenticated;
grant execute on function public.release_due_plan(timestamptz) to service_role;

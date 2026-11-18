-- Token /squadra-random: per ogni assegnazione la cui missione lo contiene si estrae a sorte
-- una squadra con almeno un membro presente; il nome sostituisce il token nell'avviso e (lato app) nel testo.

alter table public.assignments
  add column random_group_id bigint null
  constraint assignments_random_group_id_fkey
  references public.groups (id) on delete set null;

-- Sostituisce il token (senza distinguere maiuscole, tutte le occorrenze) col nome squadra o col testo di ripiego.
create or replace function private.squadra_random_text(p_text text, p_group bigint)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if p_text is null or p_text !~* '/squadra-random' then
    return p_text;
  end if;
  select coalesce(nullif(btrim(g.name), ''), 'Squadra ' || g.id) into v_name
  from public.groups g where g.id = p_group;
  return regexp_replace(p_text, '/squadra-random', replace(coalesce(v_name, 'una squadra a caso'), '\', '\\'), 'gi');
end;
$$;

revoke execute on function private.squadra_random_text(text, bigint) from public, anon, authenticated;

-- Estrazione alla creazione dell'assegnazione (persona e/o squadra). AFTER INSERT: nelle righe duello
-- entrambe le assegnazioni sono gia' visibili.
create or replace function private.assign_persona_random()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_persona boolean;
  v_squadra boolean;
  v_person uuid;
  v_group bigint;
begin
  select (m.title ~* '/persona-random' or coalesce(m.description, '') ~* '/persona-random'),
         (m.title ~* '/squadra-random' or coalesce(m.description, '') ~* '/squadra-random')
    into v_persona, v_squadra from public.missions m where m.id = new.mission_id;
  v_persona := coalesce(v_persona, false) and new.random_person_id is null;
  v_squadra := coalesce(v_squadra, false) and new.random_group_id is null;
  if not v_persona and not v_squadra then
    return null;
  end if;

  if v_persona then
    select p.id into v_person
    from public.profiles p
    where private.plan_present(p.id)
      and p.id is distinct from new.user_id
      and not exists (
        select 1 from public.group_members gm
        where gm.user_id = p.id and gm.group_id = new.group_id)
      and not exists (
        select 1 from public.assignments o
        where new.duel_id is not null and o.duel_id = new.duel_id and o.user_id = p.id)
    order by random()
    limit 1;
  end if;

  if v_squadra then
    select g.id into v_group
    from public.groups g
    where g.id is distinct from new.group_id
      and exists (
        select 1 from public.group_members gm
        where gm.group_id = g.id and private.plan_present(gm.user_id))
      and not exists (
        select 1 from public.group_members gm
        where gm.group_id = g.id and gm.user_id = new.user_id)
      and not exists (
        select 1 from public.assignments o
        join public.group_members gm on gm.user_id = o.user_id
        where new.duel_id is not null and o.duel_id = new.duel_id and gm.group_id = g.id)
    order by random()
    limit 1;
  end if;

  if v_person is not null or v_group is not null then
    update public.assignments
       set random_person_id = coalesce(v_person, random_person_id),
           random_group_id = coalesce(v_group, random_group_id)
     where id = new.id;
  end if;
  return null;
end;
$$;

revoke execute on function private.assign_persona_random() from public, anon, authenticated;

-- Risolve i token nel corpo dell'avviso con persona e squadra estratte per l'assegnazione piu' recente.
create or replace function private.resolve_persona_random()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_person uuid;
  v_group bigint;
begin
  if new.body is null or new.body !~* '/(persona|squadra)-random' then
    return new;
  end if;
  select a.random_person_id, a.random_group_id into v_person, v_group
  from public.assignments a
  join public.missions m on m.id = a.mission_id
  where (a.user_id = new.user_id
      or a.group_id in (select gm.group_id from public.group_members gm where gm.user_id = new.user_id))
    and (m.title ~* '/(persona|squadra)-random' or coalesce(m.description, '') ~* '/(persona|squadra)-random')
  order by coalesce(m.title <> '' and position(m.title in new.body) > 0, false) desc,
    a.released_at desc nulls last, a.id desc
  limit 1;
  new.body := private.persona_random_text(new.body, v_person);
  new.body := private.squadra_random_text(new.body, v_group);
  return new;
end;
$$;

revoke execute on function private.resolve_persona_random() from public, anon, authenticated;

-- Un ospite deve poter leggere il nome della squadra estratta per una sua assegnazione
-- (non e' la sua: groups_guest_select non basta). Helper security definer per evitare ricorsioni RLS.
create or replace function private.is_my_random_group(p_group bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.assignments a
    where a.random_group_id = p_group
      and (a.user_id = auth.uid()
           or (a.group_id is not null and a.group_id = private.my_group_id()))
  );
$$;

revoke all on function private.is_my_random_group(bigint) from public, anon;
grant execute on function private.is_my_random_group(bigint) to authenticated;

create policy groups_guest_select_random on public.groups for select to authenticated
  using (public.current_phase() <> 'arrival' and private.is_my_random_group(id));

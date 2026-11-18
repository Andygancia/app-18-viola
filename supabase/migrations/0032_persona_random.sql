-- Token /persona-random: per ogni assegnazione la cui missione lo contiene si estrae a sorte
-- un invitato presente; il nome sostituisce il token nell'avviso e (lato app) nel testo.

alter table public.assignments
  add column random_person_id uuid null
  constraint assignments_random_person_id_fkey
  references public.profiles (id) on delete set null;

-- Sostituisce il token (senza distinguere maiuscole, tutte le occorrenze) col nome o col testo di ripiego.
create or replace function private.persona_random_text(p_text text, p_person uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if p_text is null or p_text !~* '/persona-random' then
    return p_text;
  end if;
  select coalesce(nickname, display_name) into v_name from public.profiles where id = p_person;
  return regexp_replace(p_text, '/persona-random', replace(coalesce(v_name, 'una persona a caso'), '\', '\\'), 'gi');
end;
$$;

revoke execute on function private.persona_random_text(text, uuid) from public, anon, authenticated;

-- Estrazione alla creazione dell'assegnazione. AFTER INSERT: nelle righe duello entrambe le
-- assegnazioni sono gia' visibili (i trigger di riga scattano a fine istruzione).
create or replace function private.assign_persona_random()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has boolean;
  v_pick uuid;
begin
  if new.random_person_id is not null then
    return null;
  end if;
  select (m.title ~* '/persona-random' or coalesce(m.description, '') ~* '/persona-random')
    into v_has from public.missions m where m.id = new.mission_id;
  if not coalesce(v_has, false) then
    return null;
  end if;

  select p.id into v_pick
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

  if v_pick is not null then
    update public.assignments set random_person_id = v_pick where id = new.id;
  end if;
  return null;
end;
$$;

revoke execute on function private.assign_persona_random() from public, anon, authenticated;

drop trigger if exists assign_persona_random on public.assignments;
create trigger assign_persona_random
  after insert on public.assignments
  for each row execute function private.assign_persona_random();

-- Risolve il token nel corpo dell'avviso con la persona estratta per l'assegnazione piu' recente.
create or replace function private.resolve_persona_random()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_person uuid;
begin
  if new.body is null or new.body !~* '/persona-random' then
    return new;
  end if;
  select a.random_person_id into v_person
  from public.assignments a
  join public.missions m on m.id = a.mission_id
  where (a.user_id = new.user_id
      or a.group_id in (select gm.group_id from public.group_members gm where gm.user_id = new.user_id))
    and (m.title ~* '/persona-random' or coalesce(m.description, '') ~* '/persona-random')
  order by coalesce(m.title <> '' and position(m.title in new.body) > 0, false) desc,
    a.released_at desc nulls last, a.id desc
  limit 1;
  new.body := private.persona_random_text(new.body, v_person);
  return new;
end;
$$;

revoke execute on function private.resolve_persona_random() from public, anon, authenticated;

drop trigger if exists resolve_persona_random on public.notifications;
create trigger resolve_persona_random
  before insert on public.notifications
  for each row execute function private.resolve_persona_random();

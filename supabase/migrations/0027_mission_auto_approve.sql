-- Approvazione automatica per missione: missions.auto_approve decide se le prove di quella
-- missione nascono approvate. event_settings.auto_approve non viene piu' letto dal trigger
-- (la colonna resta, ma e' inutilizzata). Le prove gia' in attesa non cambiano stato.
alter table public.missions add column auto_approve boolean not null default false;

-- Chi aveva l'approvazione automatica globale la eredita su tutte le missioni esistenti
-- (i duelli sono sempre approvati dal trigger, quindi restano a false).
-- Il trigger missions_mark_plan_stale (0020) scatterebbe anche per questo backfill e segnerebbe
-- il piano come non aggiornato senza che il host abbia cambiato nulla: lo disattivo solo qui.
alter table public.missions disable trigger missions_mark_plan_stale;
update public.missions
set auto_approve = coalesce((select auto_approve from public.event_settings where id = 1), false)
where kind <> 'duel';
alter table public.missions enable trigger missions_mark_plan_stale;

-- set_submission_status(): ridefinita da 0023; legge il flag della missione, non quello globale.
create or replace function public.set_submission_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  auto boolean;
begin
  -- Ora di invio = ora di salvataggio sul server (decide il vincitore del duello): mai quella del client.
  new.created_at := now();
  select m.auto_approve or m.kind = 'duel' into auto
  from public.assignments a
  join public.missions m on m.id = a.mission_id
  where a.id = new.assignment_id;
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

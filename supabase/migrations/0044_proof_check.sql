-- Le prove degli invitati devono rispettare i requisiti della missione anche se inserite
-- direttamente via API. Salta i casi di sistema: start_vote (flag), service role/cron
-- (auth.uid() nullo) e host. Il nome sta prima di guard_duel_submission e set_submission_status
-- (i trigger BEFORE scattano in ordine alfabetico).
create or replace function private.check_submission_proof()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
begin
  if current_setting('vv.vote_start', true) = 'on' then
    return new;
  end if;
  if auth.uid() is null or public.is_host() then
    return new;
  end if;
  -- Casi che le RLS di submissions_guest_insert rifiutano comunque (prova altrui, fase non
  -- "missions", assegnazione non propria o scaduta): lascio a loro l'errore, cosi' l'app continua
  -- a distinguere phase_closed / expired.
  if new.submitted_by is distinct from auth.uid()
     or public.current_phase() <> 'missions'
     or not private.is_my_assignment(new.assignment_id)
     or exists (
       select 1 from public.assignments a
       where a.id = new.assignment_id and a.expires_at is not null and now() >= a.expires_at
     ) then
    return new;
  end if;

  select mi.active, mi.requires_photo, mi.requires_text into m
  from public.assignments a
  join public.missions mi on mi.id = a.mission_id
  where a.id = new.assignment_id;
  if not found then
    return new;
  end if;

  if not m.active then
    raise exception 'inactive';
  end if;

  if m.requires_text then
    if new.photo_path is not null
       or char_length(btrim(coalesce(new.note, ''))) not between 1 and 500 then
      raise exception 'invalid_proof';
    end if;
  elsif m.requires_photo then
    if new.photo_path is distinct from (new.submitted_by::text || '/' || new.id::text || '.jpg')
       or not exists (
         select 1 from storage.objects o
         where o.bucket_id = 'proofs' and o.name = new.photo_path
       ) then
      raise exception 'invalid_proof';
    end if;
  elsif new.photo_path is not null then
    raise exception 'invalid_proof';
  end if;

  new.mission_title := null;
  new.author_label := null;
  return new;
end;
$$;

revoke all on function private.check_submission_proof() from public, anon, authenticated;

drop trigger if exists check_submission_proof on public.submissions;
create trigger check_submission_proof
  before insert on public.submissions
  for each row execute function private.check_submission_proof();

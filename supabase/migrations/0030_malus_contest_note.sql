-- Nota facoltativa (max 200 caratteri) quando il bersaglio contesta un malus.
alter table public.malus_reports
  add column contest_note text null check (char_length(contest_note) <= 200);

drop function public.contest_malus(bigint);

create function public.contest_malus(p_report bigint, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.malus_reports;
  note_clean text := nullif(btrim(p_note), '');
begin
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

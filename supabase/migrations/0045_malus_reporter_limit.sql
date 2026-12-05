-- Questa migrazione aggiunge il limite per segnalatore: 3 segnalazioni ogni 10 minuti.
-- report_malus(): un invitato ne segnala un altro; il malus si applica subito.
-- L'advisory lock serializza le segnalazioni concorrenti dello stesso bersaglio e tipo.
create or replace function public.report_malus(p_target uuid, p_malus_type bigint, p_note text default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  mt public.malus_types;
  note_clean text := nullif(btrim(coalesce(p_note, '')), '');
  new_id bigint;
begin
  if public.current_phase() <> 'missions' then
    raise exception 'not_missions_phase';
  end if;
  if p_target is not distinct from me then
    raise exception 'self_report';
  end if;
  if (select count(*) from public.profiles p
      where p.id in (me, p_target) and p.role = 'guest' and not p.is_host and p.disabled_at is null) <> 2 then
    raise exception 'invalid_guest';
  end if;
  -- Al massimo 3 segnalazioni ogni 10 minuti per segnalante (lock: niente corse in parallelo).
  perform pg_advisory_xact_lock(hashtextextended('malus-reporter:' || me::text, 0));
  if (select count(*) from public.malus_reports
      where reporter_id = me and created_at > now() - interval '10 minutes') >= 3 then
    raise exception 'too_many';
  end if;
  select * into mt from public.malus_types where id = p_malus_type;
  if not found then
    raise exception 'invalid_malus';
  end if;
  if char_length(note_clean) > 200 then
    raise exception 'note_too_long';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_target::text || ':' || p_malus_type::text, 0));
  if exists (
    select 1 from public.malus_reports r
    where r.target_id = p_target and r.malus_type_id = p_malus_type
      and r.status <> 'annulled' and r.created_at > now() - interval '5 minutes'
  ) then
    raise exception 'duplicate';
  end if;

  insert into public.malus_reports (target_id, reporter_id, malus_type_id, title, points, note)
    values (p_target, me, mt.id, mt.title, mt.points, note_clean)
    returning id into new_id;
  perform public.notify_users(array[p_target], 'malus', 'MALUS',
    '-' || mt.points || ' punti · ' || mt.title, '/malus');
  return new_id;
end;
$$;

revoke execute on function public.report_malus(uuid, bigint, text) from public, anon;
grant execute on function public.report_malus(uuid, bigint, text) to authenticated;

-- Atomic replacement of a mission's audience (column + list) in one transaction.
create or replace function public.set_mission_audience(
  p_mission_id bigint,
  p_audience text,
  p_user_ids uuid[]
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated int;
begin
  if not public.is_host() then
    raise exception 'not_host';
  end if;
  update public.missions
    set audience = p_audience
    where id = p_mission_id and kind in ('individual', 'group');
  get diagnostics updated = row_count;
  if updated = 0 then
    return false;
  end if;
  delete from public.mission_audience where mission_id = p_mission_id;
  if p_audience <> 'all' then
    -- Only existing non-host guests: ids deleted meanwhile (or a host id) are skipped.
    insert into public.mission_audience (mission_id, user_id)
      select distinct p_mission_id, p.id
      from unnest(p_user_ids) as u
      join public.profiles p on p.id = u and not p.is_host;
  end if;
  return true;
end;
$$;

revoke all on function public.set_mission_audience(bigint, text, uuid[]) from public, anon;
grant execute on function public.set_mission_audience(bigint, text, uuid[]) to authenticated;

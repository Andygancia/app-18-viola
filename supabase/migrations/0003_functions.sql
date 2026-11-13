-- Song requests: per-guest limit and guest-inserted rows are never "played".
create or replace function public.song_requests_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  max_songs int;
  current_count int;
begin
  select max_songs_per_guest into max_songs from public.event_settings where id = 1;
  select count(*) into current_count from public.song_requests where user_id = new.user_id;
  if max_songs is not null and current_count >= max_songs then
    raise exception 'song_limit_reached';
  end if;
  if auth.uid() is not null and not public.is_host() then
    new.played := false;
  end if;
  return new;
end;
$$;

drop trigger if exists song_requests_before_insert on public.song_requests;
create trigger song_requests_before_insert
  before insert on public.song_requests
  for each row execute function public.song_requests_before_insert();

-- Realtime: phase changes are pushed to guests.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_settings'
  ) then
    alter publication supabase_realtime add table public.event_settings;
  end if;
end;
$$;

-- Submissions: the client never chooses status; auto_approve skips the host review.
create or replace function public.set_submission_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  auto boolean;
begin
  select auto_approve into auto from public.event_settings where id = 1;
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

-- Scoring. Each approved submission counts once per assignment; group
-- assignments count for every member of the group.
create or replace function public.leaderboard()
returns table (user_id uuid, display_name text, points int, completed int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_host()
     and not coalesce((select leaderboard_visible from public.event_settings where id = 1), false) then
    raise exception 'leaderboard_hidden';
  end if;
  return query
  with scored as (
    select p.id as uid, a.id as aid, m.points as pts
    from public.profiles p
    join public.assignments a
      on a.user_id = p.id
      or a.group_id = (select gm.group_id from public.group_members gm where gm.user_id = p.id)
    join public.missions m on m.id = a.mission_id
    where not p.is_host
      and exists (
        select 1 from public.submissions s
        where s.assignment_id = a.id and s.status = 'approved'
      )
  )
  select p.id, p.display_name, coalesce(sum(sc.pts), 0)::int, count(sc.aid)::int
  from public.profiles p
  left join scored sc on sc.uid = p.id
  where not p.is_host
  group by p.id, p.display_name
  order by 3 desc, p.display_name asc;
end;
$$;

revoke execute on function public.leaderboard() from public, anon;
grant execute on function public.leaderboard() to authenticated;

-- The caller's own total, available even while the leaderboard is hidden.
create or replace function public.my_points()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(m.points), 0)::int
  from public.assignments a
  join public.missions m on m.id = a.mission_id
  where (
      a.user_id = auth.uid()
      or a.group_id = (select gm.group_id from public.group_members gm where gm.user_id = auth.uid())
    )
    and exists (
      select 1 from public.submissions s
      where s.assignment_id = a.id and s.status = 'approved'
    );
$$;

revoke execute on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

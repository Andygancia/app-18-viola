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

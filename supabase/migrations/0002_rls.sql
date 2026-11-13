-- Helper functions (security definer: bypass RLS to avoid recursion).

create function public.is_host()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_host from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

-- Non-exposed schema: PostgREST does not serve it, so these helpers are not RPC-callable.
create schema private;
grant usage on schema private to authenticated;

create function private.my_group_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select gm.group_id from public.group_members gm where gm.user_id = auth.uid();
$$;

create function public.current_phase()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select phase from public.event_settings where id = 1;
$$;

-- True if the current user owns the assignment directly or via their group.
create function private.is_my_assignment(a_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.assignments a
    where a.id = a_id
      and (a.user_id = auth.uid()
           or (a.group_id is not null and a.group_id = private.my_group_id()))
  );
$$;

revoke all on function public.is_host(), private.my_group_id(),
  public.current_phase(), private.is_my_assignment(bigint) from public, anon;
grant execute on function public.is_host(), private.my_group_id(),
  public.current_phase(), private.is_my_assignment(bigint) to authenticated;

-- Guests may only edit these profile columns (host edits go through service role).
revoke update on public.profiles from authenticated;
grant update (display_name, rules_accepted_at) on public.profiles to authenticated;

-- Submissions: the client cannot choose status / reviewed_at on insert.
create function public.set_submission_status()
returns trigger
language plpgsql
as $$
begin
  new.status := 'pending';
  new.reviewed_at := null;
  return new;
end;
$$;

create trigger set_submission_status
  before insert on public.submissions
  for each row execute function public.set_submission_status();

-- Enable RLS everywhere.
alter table public.profiles enable row level security;
alter table public.event_settings enable row level security;
alter table public.info_sections enable row level security;
alter table public.song_requests enable row level security;
alter table public.missions enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_host = false);
create policy profiles_host_all on public.profiles for all to authenticated
  using (public.is_host()) with check (public.is_host());

-- event_settings
create policy event_settings_select on public.event_settings for select to authenticated using (true);
create policy event_settings_host_update on public.event_settings for update to authenticated
  using (public.is_host()) with check (public.is_host());

-- info_sections
create policy info_sections_select on public.info_sections for select to authenticated using (true);
create policy info_sections_host_all on public.info_sections for all to authenticated
  using (public.is_host()) with check (public.is_host());

-- song_requests
create policy song_requests_own_select on public.song_requests for select to authenticated
  using (user_id = auth.uid());
create policy song_requests_own_insert on public.song_requests for insert to authenticated
  with check (user_id = auth.uid());
create policy song_requests_own_delete on public.song_requests for delete to authenticated
  using (user_id = auth.uid());
create policy song_requests_host_select on public.song_requests for select to authenticated
  using (public.is_host());
create policy song_requests_host_update on public.song_requests for update to authenticated
  using (public.is_host()) with check (public.is_host());

-- missions
create policy missions_guest_select on public.missions for select to authenticated
  using (
    public.current_phase() <> 'arrival'
    and exists (
      select 1 from public.assignments a
      where a.mission_id = missions.id
        and (a.user_id = auth.uid()
             or (a.group_id is not null and a.group_id = private.my_group_id()))
    )
  );
create policy missions_host_all on public.missions for all to authenticated
  using (public.is_host()) with check (public.is_host());

-- groups / group_members
create policy groups_guest_select on public.groups for select to authenticated
  using (public.current_phase() <> 'arrival' and id = private.my_group_id());
create policy groups_host_all on public.groups for all to authenticated
  using (public.is_host()) with check (public.is_host());

create policy group_members_guest_select on public.group_members for select to authenticated
  using (public.current_phase() <> 'arrival' and group_id = private.my_group_id());
create policy group_members_host_all on public.group_members for all to authenticated
  using (public.is_host()) with check (public.is_host());

-- assignments
create policy assignments_guest_select on public.assignments for select to authenticated
  using (
    public.current_phase() <> 'arrival'
    and (user_id = auth.uid()
         or (group_id is not null and group_id = private.my_group_id()))
  );
create policy assignments_host_all on public.assignments for all to authenticated
  using (public.is_host()) with check (public.is_host());

-- submissions
create policy submissions_guest_select on public.submissions for select to authenticated
  using (private.is_my_assignment(assignment_id));
create policy submissions_guest_insert on public.submissions for insert to authenticated
  with check (
    submitted_by = auth.uid()
    and public.current_phase() = 'missions'
    and private.is_my_assignment(assignment_id)
  );
create policy submissions_host_select on public.submissions for select to authenticated
  using (public.is_host());
create policy submissions_host_update on public.submissions for update to authenticated
  using (public.is_host()) with check (public.is_host());

-- Storage: private bucket for proof photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('proofs', 'proofs', false, 5242880, '{image/jpeg}')
  on conflict (id) do update set
    public = false, file_size_limit = 5242880, allowed_mime_types = '{image/jpeg}';

create policy proofs_guest_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy proofs_guest_select on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy proofs_host_select on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and public.is_host());

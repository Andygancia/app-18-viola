-- Proofs survive guest deletion: when the host deletes a guest, their mission photos stay.
-- - submissions.submitted_by / assignment_id become nullable and "on delete set null".
--   Individual proofs lose their assignment (it still cascades from the profile), so they
--   score nothing; group proofs keep their assignment and the team keeps the points.
-- - Before a profile is deleted, the mission title and "name (nickname)" are saved on the
--   submission so Foto can still describe and name the photo.
-- Orphaned proofs (assignment_id null) are hidden from Revisione and its counters; Foto lists
-- only those with a photo, so a note-only orphaned proof stays invisible until Reset serata.

alter table public.submissions
  add column if not exists mission_title text,
  add column if not exists author_label text;

alter table public.submissions alter column submitted_by drop not null;
alter table public.submissions alter column assignment_id drop not null;

-- Recreate the two foreign keys with "on delete set null", looking up their real names.
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.submissions'::regclass
      and con.contype = 'f'
      and att.attname in ('submitted_by', 'assignment_id')
  loop
    execute format('alter table public.submissions drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.submissions
  add constraint submissions_submitted_by_fkey
    foreign key (submitted_by) references public.profiles (id) on delete set null,
  add constraint submissions_assignment_id_fkey
    foreign key (assignment_id) references public.assignments (id) on delete set null;

create or replace function private.snapshot_proofs_before_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.submissions s
  set author_label = coalesce(
        s.author_label,
        old.display_name || coalesce(' (' || old.nickname || ')', '')
      ),
      mission_title = coalesce(
        s.mission_title,
        (select m.title
         from public.assignments a
         join public.missions m on m.id = a.mission_id
         where a.id = s.assignment_id)
      )
  where s.submitted_by = old.id
     or exists (
       select 1 from public.assignments a
       where a.id = s.assignment_id and a.user_id = old.id
     );
  return old;
end;
$$;

revoke all on function private.snapshot_proofs_before_profile_delete() from public, anon, authenticated;

drop trigger if exists snapshot_proofs_before_profile_delete on public.profiles;
create trigger snapshot_proofs_before_profile_delete
  before delete on public.profiles
  for each row execute function private.snapshot_proofs_before_profile_delete();

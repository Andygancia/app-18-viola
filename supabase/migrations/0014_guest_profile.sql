-- Soprannome e foto profilo degli invitati.

-- Il soprannome arriva gia' normalizzato (normalizeNickname): niente spazi ai bordi,
-- niente spazi doppi, niente caratteri di controllo. Il check vale anche per gli update REST.
-- avatar_path punta solo a un file nella cartella dell'invitato stesso: cosi' "Togli foto"
-- dell'host non puo' cancellare il file di un altro.
alter table public.profiles
  add column nickname text null
    constraint profiles_nickname_check
    check (nickname is null
           or (nickname = btrim(nickname)
               and char_length(nickname) between 2 and 20
               and nickname !~ '[[:cntrl:]]'
               and nickname !~ '\s\s')),
  add column avatar_path text null,
  add constraint profiles_avatar_path_own
    check (avatar_path is null or avatar_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.jpg$'));

create unique index profiles_nickname_lower_idx on public.profiles (lower(btrim(nickname)));

-- Gli invitati aggiornano solo queste colonne; la policy profiles_update_own limita le righe.
revoke update on public.profiles from authenticated;
grant update (rules_accepted_at, nickname, avatar_path) on public.profiles to authenticated;

-- 0010 concede select per colonna: le nuove colonne vanno aggiunte.
grant select (nickname, avatar_path) on public.profiles to authenticated;

alter table public.saved_evening_guests add column nickname text null;

-- Bucket avatars: privato, solo JPEG, 2 MB, percorso <user_id>/<uuid>.jpg.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 2097152, '{image/jpeg}')
  on conflict (id) do update set
    public = false, file_size_limit = 2097152, allowed_mime_types = '{image/jpeg}';

create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars');
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete_own_or_host on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_host()));

-- leaderboard(): stesso corpo, ordinamento e grant di 0003, con nickname e avatar_path.
drop function public.leaderboard();

create function public.leaderboard()
returns table (user_id uuid, display_name text, nickname text, avatar_path text, points int, completed int)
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
  select p.id, p.display_name, p.nickname, p.avatar_path,
         coalesce(sum(sc.pts), 0)::int, count(sc.aid)::int
  from public.profiles p
  left join scored sc on sc.uid = p.id
  where not p.is_host
  group by p.id, p.display_name, p.nickname, p.avatar_path
  order by 5 desc, p.display_name asc;
end;
$$;

revoke execute on function public.leaderboard() from public, anon;
grant execute on function public.leaderboard() to authenticated;

-- Salva serata copia anche le foto delle prove (tutte, anche rifiutate) in un bucket a parte,
-- così sopravvivono al Reset serata (che svuota solo "proofs" e "avatars").
-- Percorso: <evening_id>/<submission_id>.jpg. Missione, autore, stato ed esito sfida sono salvati
-- come testo: dopo il reset i dati vivi non esistono più.

create table public.saved_evening_photos (
  id bigint generated always as identity primary key,
  evening_id bigint not null references public.saved_evenings (id) on delete cascade,
  photo_path text not null,
  mission text not null,
  who text not null,
  status text not null check (status in ('pending', 'approved', 'rejected')),
  duel text,
  taken_at timestamptz not null
);
create index saved_evening_photos_evening_idx on public.saved_evening_photos (evening_id);

alter table public.saved_evening_photos enable row level security;
revoke all on public.saved_evening_photos from anon, authenticated;
grant select, insert, delete on public.saved_evening_photos to authenticated;
grant usage on sequence public.saved_evening_photos_id_seq to authenticated;

create policy saved_evening_photos_host on public.saved_evening_photos
  for all to authenticated using (public.is_host()) with check (public.is_host());

-- Bucket evening_photos: privato, solo JPEG, 5 MB (come proofs), solo host.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('evening_photos', 'evening_photos', false, 5242880, '{image/jpeg}')
  on conflict (id) do update set
    public = false, file_size_limit = 5242880, allowed_mime_types = '{image/jpeg}';

create policy evening_photos_host_select on storage.objects for select to authenticated
  using (bucket_id = 'evening_photos' and public.is_host());
create policy evening_photos_host_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'evening_photos' and public.is_host());
create policy evening_photos_host_delete on storage.objects for delete to authenticated
  using (bucket_id = 'evening_photos' and public.is_host());

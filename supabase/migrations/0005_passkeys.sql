-- Passkeys (Face ID / Touch ID login). Optional: username + PIN always keeps working.
create table public.passkeys (
  id text primary key,                 -- credential ID, base64url
  user_id uuid not null references public.profiles (id) on delete cascade,
  public_key text not null,            -- base64url
  counter bigint not null default 0,
  transports text[],
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index passkeys_user_id_idx on public.passkeys (user_id);

alter table public.passkeys enable row level security;

-- Guests can see and delete only their own passkeys; rows are written by the
-- server with the service role (no insert/update policy).
create policy passkeys_select_own on public.passkeys for select to authenticated
  using (user_id = auth.uid());
create policy passkeys_delete_own on public.passkeys for delete to authenticated
  using (user_id = auth.uid());

create table public.webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  challenge text not null,
  kind text not null check (kind in ('register', 'login')),
  expires_at timestamptz not null
);

-- RLS on, no policy: only the service role can touch challenges.
alter table public.webauthn_challenges enable row level security;

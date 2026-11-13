-- Schema applicativo della festa.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_.]{3,20}$'),
  display_name text not null check (btrim(display_name) <> '' and char_length(display_name) <= 40),
  is_host boolean not null default false,
  rules_accepted_at timestamptz,
  checked_in_at timestamptz default now(),
  created_at timestamptz default now()
);

create table public.event_settings (
  id int primary key check (id = 1),
  phase text not null default 'arrival' check (phase in ('arrival', 'missions', 'finished')),
  join_code text not null,
  individual_per_player int not null default 3,
  group_size int not null default 4 check (group_size >= 2),
  max_songs_per_guest int not null default 3,
  auto_approve boolean not null default false,
  leaderboard_visible boolean not null default false
);

create table public.info_sections (
  id bigint generated always as identity primary key,
  title text,
  body text,
  position int,
  is_rule boolean not null default false
);

create table public.song_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) <= 120),
  artist text not null check (char_length(artist) <= 120),
  link text check (link is null or (char_length(link) <= 500 and link ~ '^https://')),
  played boolean not null default false,
  created_at timestamptz default now()
);

create table public.missions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('individual', 'specific', 'group')),
  title text,
  description text,
  points int not null check (points > 0),
  requires_photo boolean not null default true,
  target_user_id uuid references public.profiles (id) on delete cascade,
  active boolean not null default true,
  check ((kind = 'specific') = (target_user_id is not null))
);

create table public.groups (
  id bigint generated always as identity primary key,
  name text
);

create table public.group_members (
  group_id bigint not null references public.groups (id) on delete cascade,
  user_id uuid primary key references public.profiles (id) on delete cascade
);

create table public.assignments (
  id bigint generated always as identity primary key,
  mission_id bigint not null references public.missions (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  group_id bigint references public.groups (id) on delete cascade,
  check ((user_id is not null) <> (group_id is not null)),
  unique (mission_id, user_id),
  unique (mission_id, group_id)
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id bigint not null references public.assignments (id) on delete cascade,
  submitted_by uuid not null references public.profiles (id) on delete cascade,
  photo_path text,
  note text check (char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz default now(),
  reviewed_at timestamptz
);

create unique index submissions_one_active_per_assignment
  on public.submissions (assignment_id)
  where status in ('pending', 'approved');

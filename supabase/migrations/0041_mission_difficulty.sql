alter table public.missions add column difficulty smallint not null default 1 check (difficulty between 1 and 3);

-- profiles.username e' solo un identificativo interno: gli utenti autenticati non lo leggono,
-- cosi' non possono provare i PIN direttamente su Supabase Auth.
revoke select on public.profiles from authenticated;
grant select (id, display_name, is_host, rules_accepted_at, checked_in_at, created_at, login_name)
  on public.profiles to authenticated;

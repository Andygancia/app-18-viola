-- Guests must not be able to read each other's login names.
revoke select (login_name) on public.profiles from authenticated;

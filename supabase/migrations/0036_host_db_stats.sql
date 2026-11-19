-- Host dashboard: read-only database load figures (connections and transactions).
-- security definer so the host can read pg_stat_* without extra roles; guarded by is_host().
create function public.host_db_stats()
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_clients int;
  v_active int;
  v_xact bigint;
begin
  if not public.is_host() then
    raise exception 'not_host' using errcode = '42501';
  end if;

  select count(*)::int,
         (count(*) filter (where state = 'active'))::int
    into v_clients, v_active
    from pg_catalog.pg_stat_activity
   where datname = current_database()
     and backend_type = 'client backend'
     and pid <> pg_backend_pid();

  select coalesce(xact_commit + xact_rollback, 0)
    into v_xact
    from pg_catalog.pg_stat_database
   where datname = current_database();

  return json_build_object(
    'active', v_active,
    'clients', v_clients,
    'max_connections', current_setting('max_connections')::int,
    'xact', coalesce(v_xact, 0),
    'at', now()
  );
end;
$$;

revoke all on function public.host_db_stats() from public, anon;
grant execute on function public.host_db_stats() to authenticated;

-- /votazione: il token non deve mai arrivare agli invitati negli avvisi (toast e push).
-- I testi "Nuovo duello!", "Nuova missione!", "Mancano 5 minuti!", "Una missione solo per te"
-- usano il titolo grezzo della missione: qui si toglie il token da titolo e corpo prima dell'insert.
--
-- Ordine: i trigger BEFORE della stessa tabella scattano in ordine alfabetico di nome.
-- strip_votazione_token deve venire DOPO resolve_persona_random, che cerca il titolo grezzo
-- della missione (con il token) dentro il corpo per scegliere l'assegnazione giusta.

create or replace function private.strip_votazione_token()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Nessun token: avviso intatto (i corpi di malus e bonus sono letti dal client).
  if coalesce(new.title, '') !~* '/votazione' and coalesce(new.body, '') !~* '/votazione' then
    return new;
  end if;
  if new.title ~* '/votazione' then
    new.title := btrim(regexp_replace(regexp_replace(new.title, '/votazione', '', 'gi'), ' {2,}', ' ', 'g'));
  end if;
  if new.body ~* '/votazione' then
    new.body := btrim(regexp_replace(regexp_replace(new.body, '/votazione', '', 'gi'), ' {2,}', ' ', 'g'));
  end if;
  return new;
end;
$$;

revoke execute on function private.strip_votazione_token() from public, anon, authenticated;

drop trigger if exists strip_votazione_token on public.notifications;
create trigger strip_votazione_token
  before insert on public.notifications
  for each row execute function private.strip_votazione_token();

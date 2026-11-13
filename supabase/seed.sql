insert into public.event_settings (id, phase, join_code)
values (1, 'arrival', 'FESTA2026')
on conflict (id) do nothing;

insert into public.info_sections (title, body, position, is_rule) values
  ('Benvenuti', 'Qui trovi tutte le informazioni sulla festa.', 1, false),
  ('Regole della festa', 'Divertiti e rispetta gli altri ospiti.', 2, true);

insert into public.missions (kind, title, description, points) values
  ('individual', 'Selfie con il festeggiato', 'Fatti un selfie con il festeggiato.', 10),
  ('individual', 'Brindisi', 'Fai un brindisi con tre persone diverse.', 10),
  ('individual', 'Passo di danza', 'Insegna un passo di danza a un altro ospite.', 15),
  ('individual', 'Foto di un oggetto rosso', 'Trova e fotografa un oggetto rosso.', 5),
  ('individual', 'Complimento', 'Fai un complimento sincero a uno sconosciuto.', 5),
  ('individual', 'Barzelletta', 'Racconta una barzelletta a qualcuno.', 10),
  ('group', 'Foto di gruppo buffa', 'Una foto di gruppo con la posa più strana.', 30),
  ('group', 'Piramide umana', 'Costruite una piramide umana (con prudenza).', 40);

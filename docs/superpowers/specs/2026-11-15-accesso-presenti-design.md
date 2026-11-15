# Accesso: pagina "Presenti" per l'autista

## Perché

L'autista della navetta deve sapere chi è già arrivato e chi manca, senza accedere alla dashboard.

## Decisioni prese con l'host

- **Solo lettura:** l'autista guarda, non segna presenze.
- **Navigazione:** l'account Accesso ha due schede in basso, "QR" (la pagina attuale) e "Presenti".

## Proposte dell'assistente (non contestate dall'host)

- **Contatori:** "N PRESENTI · M NON ANCORA ARRIVATI".
- **Elenchi:** prima "NON ANCORA ARRIVATI" (pallino arancione), poi "PRESENTI" (pallino verde), ciascuno in ordine alfabetico.
- **Nome:** si mostra il nome vero (`display_name`), con il soprannome tra parentesi se esiste.
- **Chi conta:** solo gli invitati (`role = 'guest'`, non host). Gli altri account Accesso e gli invitati disabilitati non compaiono.
- **Presente:** `checked_in_at` non nullo, cioè chi è entrato nell'app o è stato segnato dall'host.
- **Aggiornamento:** automatico ogni 30 secondi.
- **Stile:** nero e viola VV18, come la pagina QR.
- **Accesso:** la pagina è riservata agli utenti Accesso. Gli altri vengono rimandati alla loro pagina. Un autista disabilitato viene buttato fuori come già avviene.
- **Database:** non serve nessuna modifica, perché gli utenti autenticati possono già leggere `display_name`, `nickname`, `checked_in_at`, `role`, `is_host` e `disabled_at`.

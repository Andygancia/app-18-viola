# Navetta: andata e ritorno per l'autista

## Perché

L'autista della navetta deve vedere solo le persone che porta in quel viaggio, e sapere chi è già salito. L'host decide chi prende la navetta all'andata e chi al ritorno, e quale viaggio è in corso.

## Decisioni dell'host

- **Dove si sceglie:** nella dashboard, sezione Invitati, l'host sceglie per ogni invitato se prende la navetta all'**andata** e/o al **ritorno**.
- **Viaggio attivo:** lo attiva l'host. "Navetta per l'autista" può essere Nessuna, Andata o Ritorno.
- **Andata:** la presenza si segna col QR, cioè con il primo accesso all'app come oggi. L'autista guarda soltanto.
- **Ritorno:** la presenza la segna l'autista toccando i nomi.

## Proposte dell'assistente (accettate dall'host)

### Pagina "Presenti" dell'autista (`/accesso/presenti`)

- **Nessuna:** mostra il testo `Nessun viaggio in corso.`
- **Andata:**
  - mostra solo gli invitati con la casella "Andata", divisi in `NON ANCORA ARRIVATI` (pallino arancione) e `PRESENTI` (pallino verde);
  - presente vuol dire `checked_in_at` non nullo: QR, oppure segnato a mano dall'host come oggi;
  - intestazione: `ANDATA · N PRESENTI · M NON ANCORA ARRIVATI`;
  - solo lettura.
- **Ritorno:**
  - mostra solo gli invitati con la casella "Ritorno", divisi in `NON ANCORA SALITI` (arancione) e `SALITI` (verde);
  - intestazione: `RITORNO · N SALITI · M NON ANCORA SALITI`;
  - toccando un nome lo si sposta da una lista all'altra, e toccandolo di nuovo torna indietro;
  - il cambio si vede subito sul telefono dell'autista.
- **Elenco in tutte le modalità:**
  - compaiono solo gli invitati veri (`role = 'guest'`, non host, non disabilitati);
  - ordine alfabetico, con il nome e il soprannome tra parentesi;
  - aggiornamento automatico ogni 30 secondi, come oggi.

### Dashboard, sezione Invitati

- **Selettore "Navetta per l'autista":** Nessuna / Andata / Ritorno.
- **Caselle per invitato:** "Andata" e "Ritorno".
- **Stato del ritorno:** quando il ritorno è attivo, per chi ha "Ritorno" l'host vede se risulta "Salito" e può correggerlo con un tasto.

### Regole

- **All'inizio:** viaggio su Nessuna, nessuna casella spuntata e nessuno salito.
- **Reset serata:** azzera caselle e "salito", e rimette il viaggio su Nessuna.
- **Autista che segna "salito":** può farlo solo un utente Accesso, solo con il viaggio Ritorno attivo e solo per un invitato con la casella Ritorno. Gli altri tentativi vengono rifiutati.
- **Host:** può correggere "salito" in qualsiasi momento.
- **Togliere la casella Ritorno:** azzera anche il suo "salito".
- **Invitati:** non vedono nulla di tutto questo.

## Approcci considerati

- **Colonne nuove su `profiles` e `event_settings` (scelto).** Tre colonne su `profiles` (andata, ritorno, ora di salita al ritorno) e una su `event_settings` (viaggio attivo). Le scritture passano da azioni server con controllo del ruolo, che usano la chiave di servizio come le altre azioni dell'host. È semplice e segue lo stile del progetto.
- **Tabella separata per i viaggi.** È più flessibile, per esempio con più navette, ma qui non serve.

## Lasciato a chi costruisce

Nomi delle colonne, forma delle azioni, interfaccia esatta della dashboard (nello stile host attuale) e aggiornamento immediato dopo il tocco dell'autista.

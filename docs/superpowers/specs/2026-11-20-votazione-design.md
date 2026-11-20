# /votazione — il pubblico decide l'esito della missione

Data: 2026-11-20

## Intento

Un nuovo comando `/votazione`, scritto nel titolo o nella descrizione della missione come
`/persona-random` e `/squadra-random`. Quando c'è, l'esito della missione non lo decide la
prova né l'host: lo decidono **gli altri invitati, votando dalla loro app**, e vince la maggioranza.
La sfida si fa **dal vivo, davanti a tutti** (braccio di ferro, karaoke…): niente foto né testo.

- **Duello:** gli altri votano chi dei due ha vinto.
- **Missione normale** (individual, specific, group): gli altri votano se chi l'ha ricevuta ce l'ha fatta (Sì / No).

Perché: coinvolgere tutta la festa nelle sfide e far decidere al pubblico ciò che si vede dal vivo.

## Comportamento (deciso con l'utente)

1. **Comando.** `/votazione` compare nel menu "/" del form missione (MissionForm, `commands.ts`).
   Nel testo mostrato agli invitati il token **sparisce** (sostituito con stringa vuota, spazi ripuliti).
2. **Apertura.** Chi ha la missione, al posto di "Invia prova", vede il bottone **"Fatto! Fate votare"**.
   Nel duello lo vedono entrambi i duellanti; basta che lo prema uno. Dopo, entrambi vedono "Votazione in corso".
3. **Chiamata al voto.** Tutti gli altri invitati **presenti** ricevono un pop-up a schermo intero con suono,
   come l'allarme missione:
   - duello: "Chi ha vinto?" con i due nomi;
   - normale: "<nome> ce l'ha fatta?" Sì / No.
4. **Chi vota:** tutti gli invitati presenti **tranne i coinvolti** (il destinatario; nel duello entrambi;
   nella missione di squadra tutta la squadra). Host e account accesso non votano.
5. **Chiusura:** dopo **2 minuti** dall'apertura, oppure prima se hanno risposto tutti gli aventi diritto.
6. **Esito:** maggioranza dei voti espressi.
   - Normale: Sì → missione approvata (punti); No → rifiutata.
   - Duello: il più votato vince (punti solo a lui, come oggi).
   - **Pareggio o nessun voto → decide l'host** dalla pagina Revisione.

7. **Esito definitivo, niente secondo tentativo.** Dopo un No (o un pareggio respinto dall'host) la missione
   resta "Non superata": il bottone non ricompare e il database rifiuta una nuova prova su quell'assegnazione
   (e, nel duello, sull'intera coppia). Un duello deciso non si riapre.
8. **Presenti = check-in fatto, non disabilitati, e non a bordo della navetta del ritorno**
   (`back_boarded_at` nullo). Chi è partito non riceve il pop-up e non blocca la chiusura anticipata.
9. **Scadenza durante il voto** (scelta mia): se la missione scade o finisce la fase missioni mentre il voto
   è aperto, il voto si chiude normalmente e il risultato vale.

## Approcci considerati

1. **Il voto come "prova speciale" (scelto).** "Fatto! Fate votare" crea una riga in `submissions` senza foto,
   con nuovo stato `voting`. Alla chiusura diventa `approved` / `rejected`, o `pending` in caso di pareggio
   (finisce da sola in Revisione). Classifica, my_points, duel_winner, scheda invitato, Salva serata già
   ragionano su `approved`: non si toccano.
2. **Sistema di voto separato.** Tabella risultati a parte letta da classifica, punti, duelli, Revisione.
   Scartato: bisognerebbe riscrivere punteggi e vincitori dei duelli in molti punti, troppo rischio a ridosso della festa.

## Design (approccio 1)

### Database (nuova migrazione 0037)
- `missions`: flag di voto derivato dal testo (es. colonna generata `vote boolean` = titolo o descrizione
  contengono `/votazione`, case-insensitive). Forma esatta a scelta del builder.
- `submissions.status`: aggiungere `voting` al check e all'indice unico "una attiva per assegnazione"
  (`pending`, `approved`, `voting`). Nuova colonna `vote_closes_at timestamptz`.
- `set_submission_status()`: se la missione ha il voto → `status = 'voting'`, `vote_closes_at = now() + 2 min`
  (prima di auto_approve per-missione e dell'auto-approvazione dei duelli).
- `guard_duel_submission`: per i duelli col voto, se l'avversario ha già una prova `voting`/`approved`
  → errore (es. `vote_open`), così il secondo duellante non apre un secondo voto.
- Tabella `votes (submission_id, voter_id, choice, created_at)`, unica per (submission, votante).
  `choice`: `yes`/`no` per le normali; per i duelli l'id dell'assegnazione votata (o equivalente).
  Più un modo di registrare **"Non ho visto"** (astensione) che conta come risposta per la chiusura anticipata
  ma non come voto. Inserimento solo tramite funzione `cast_vote(...)` security definer che verifica:
  voto aperto, votante avente diritto, non coinvolto.
- `close_vote(submission_id)`: calcola il risultato e aggiorna:
  - normale: Sì>No → `approved`; No>Sì → `rejected`; pari/zero → `pending`;
  - duello: vincitore = l'assegnazione più votata. Se è quella di chi ha premuto, la sua prova → `approved`;
    altrimenti la sua prova → `rejected` e si inserisce una prova `approved` (senza foto) sull'assegnazione
    del vincitore. Pari/zero → `pending` (decide l'host).
  - salva i conteggi (es. colonne `vote_yes/vote_no` o sui voti stessi) perché l'host li veda in Revisione.
  - notifica i coinvolti dell'esito.
- Chiusura: cron ogni minuto `close_due_votes()` + chiusura immediata in `cast_vote` quando hanno risposto
  tutti + chiusura "pigra" quando qualcuno legge un voto scaduto.
- Aventi diritto: invitati presenti (stessa regola di `private.plan_present`), ruolo guest, non host,
  esclusi i coinvolti. Calcolati all'apertura (snapshot) — scelta del builder se snapshot o al volo.
- Notifiche: nuovo `kind` (es. `vote`) inviato agli aventi diritto all'apertura; il pop-up lo usa.
- `reset_evening()` cancella anche i voti (cascade da submissions va bene).

### App invitato
- Missione con voto: ProofAction mostra "Fatto! Fate votare" (nessuna foto/testo); poi stato "Votazione in corso",
  poi esito (Approvata / Non superata / Vinto / Perso / In attesa dell'host).
- Pop-up di voto a schermo intero con suono (stile MissionAlarm), priorità nella stessa coda di allarme/malus/bonus,
  bottoni grandi + "Non ho visto". Si mostra solo se il voto è ancora aperto; sparisce alla chiusura.
- Chi apre l'app mentre un voto è aperto e non ha risposto vede il pop-up.

### Host
- Revisione: le prove `pending` nate da pareggio mostrano "Pareggio: 3 – 3" (o "Nessun voto").
  Normale: Approva/Rifiuta come oggi. Duello: l'host sceglie il vincitore tra i due nomi.
- Form missione: se il testo contiene `/votazione`, le opzioni "prova foto/testo" e auto-approva sono ignorate
  (nota visibile nel form).

## Non-obiettivi
- Niente foto o video da far vedere ai votanti.
- Niente conteggio live dei voti visibile agli invitati durante il voto.
- Durata del voto non configurabile (2 minuti fissi).

## Anti-obiettivi
- Non deve cambiare nulla per le missioni senza `/votazione` (punteggi, duelli "chi prima invia", Revisione).
- Un votante non deve poter votare due volte o votare una missione in cui è coinvolto.

## Lasciato al builder
- Forma esatta delle colonne e della tabella voti, nomi delle funzioni.
- Snapshot o calcolo al volo degli aventi diritto.
- Testi esatti di pop-up ed esiti (italiano, tono dell'app).
- Pubblicazione secondo la procedura: migrazione in prod **prima** del push del codice.

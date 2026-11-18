# /persona-random: design breve

## Intento
L'host scrive `/persona-random` nel nome o nella descrizione di una missione (es. "Fatti un selfie con /persona-random").
Quando la missione arriva, chi la riceve vede al posto del segnaposto il nome di un invitato sorteggiato.
Serve per la sfida dal vivo: per la persona sorteggiata non succede nulla nell'app.

## Obiettivi
- Sorteggio **una volta per assegnazione** (invitato, squadra o giocatore di duello), salvato: il nome non cambia ai refresh.
- Candidati: invitati presenti (`role='guest'`, non host, `disabled_at is null`, `checked_in_at is not null`),
  escluso chi riceve la missione; nelle missioni a squadra esclusi i membri della squadra; nei duelli esclusi entrambi i giocatori.
- Più `/persona-random` nello stesso testo → stessa persona.
- Il nome compare in: scheda missione, dettaglio, allarme a schermo intero, notifica (push/in-app) di consegna, pagina Revisione dell'host
  (e dettaglio invitato lato host).
- Nella dashboard il testo resta col segnaposto; nel form missione un suggerimento spiega il comando.

## Non-obiettivi
- Nessuna notifica, punto o effetto per la persona sorteggiata.
- Nessun ri-sorteggio manuale.

## Anti-obiettivi
- Un nome che cambia a ogni apertura dell'app.
- Missioni che non si consegnano perché il sorteggio fallisce: se non c'è nessun candidato, il segnaposto diventa "una persona a caso".

## Approcci considerati
1. **Sorteggio al momento della consegna, salvato sull'assegnazione** (scelto): trigger `before insert` su `assignments` che,
   se il testo della missione contiene il segnaposto, sceglie una persona e la scrive in `assignments.random_person_id`.
   Copre tutti i percorsi che creano assegnazioni (piano, duelli, assegnazioni manuali).
2. Sorteggio lato client a ogni visualizzazione: scartato, il nome cambierebbe.
3. Un solo sorteggio per missione (uguale per tutti): scartato, tutti cercherebbero la stessa persona.

## Decisioni
- Migrazione 0032: colonna `assignments.random_person_id uuid references profiles(id) on delete set null`, funzione di sorteggio + trigger.
  Se la persona sorteggiata viene eliminata, si mostra "una persona a caso".
- Nome mostrato con `publicName` (soprannome se presente), come nel resto dell'app.
- Notifiche di consegna: per le missioni col segnaposto, avviso per singola assegnazione con nome risolto
  (le altre restano come oggi). Richiede di ridefinire `release_due_plan`/`release_duel_row` partendo dalla versione di 0025.
- Sostituzione del testo in un helper TS unico (`resolvePersonaRandom(text, name)`), segnaposto case-insensitive.

## Lasciato al builder
- Dove esattamente agganciare la risoluzione nei loader (load.ts, detail, alarm, review, guest detail).
- Testo e posizione del suggerimento nel MissionForm.

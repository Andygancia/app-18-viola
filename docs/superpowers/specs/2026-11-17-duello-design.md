# Missione duello (1 contro 1)

## Perché

L'host vuole un nuovo tipo di missione che metta due invitati uno contro l'altro: la stessa sfida arriva a due persone nello stesso momento e i punti vanno solo a chi la completa per primo. Rende il gioco più competitivo e crea momenti di sfida diretta durante la serata.

## Obiettivi

- Un nuovo tipo di missione **Duello**, accanto a individuale, di squadra e speciale.
- Un duello arriva a **due sfidanti** alla stessa ora, con l'avviso, come le altre missioni del piano.
- **Vince la prima prova inviata che è approvata.** Solo il vincitore prende i punti della missione; l'altro prende 0.
- Le prove dei duelli sono **approvate in automatico**. L'host può sempre rifiutarle dopo.

## Non obiettivi

- Duelli fra squadre o fra più di due persone.
- Punti al secondo classificato o punti di consolazione.
- Cambiare come funzionano le missioni individuali, di squadra e speciali.

## Da evitare a ogni costo

- Punti dati a tutti e due gli sfidanti per lo stesso duello.
- Un vincitore deciso dall'ordine in cui l'host revisiona le prove invece che dall'ora d'invio.
- Duelli che arrivano prima dell'avvio della fase missioni (regola già valida per tutto il piano).
- Un duello in cui una delle due persone non c'è, quando c'era un presente che poteva prenderne il posto.

## Decisioni dell'host

- **Regola del vincitore:** vince la prima prova inviata che è approvata. Conta l'ora d'invio della prova, non l'ora dell'approvazione.
- **Approvazione:** le prove dei duelli si approvano in automatico. L'host può rifiutarle dopo, con i pulsanti di revisione che esistono già (pagina Revisione e scheda invitato).
- **Approccio tecnico:** approccio 1 qui sotto (ogni sfidante ha la propria copia della missione, legata a quella dell'avversario).
- **Quanti duelli:** una coppia per missione duello. Se l'host crea 3 missioni duello con destinatari "Normale", nella serata ci sono 3 duelli. Per averne di più si usa "N a caso" o "Tutti" sulla missione. I duelli non fanno parte della quota di missioni individuali per invitato.
- **Rifiuto dopo la scadenza:** se l'host rifiuta la prova del vincitore quando la durata del duello è già scaduta, il duello resta chiuso: vince l'altro se ha già una prova approvata, altrimenti nessuno. Il tempo non riparte.

## Come funziona per l'invitato

- Il duello compare tra le missioni attive, con l'etichetta **Duello** e il nome (o soprannome) dell'avversario.
- Invio della prova: come per le missioni individuali (foto o no, secondo la missione). La prova viene approvata subito.
- Esiti, visti da ciascuno dei due:
  - **Duello vinto**: la propria prova è la prima inviata tra quelle approvate. Si vedono i punti guadagnati.
  - **Duello perso**: l'avversario ha una prova approvata inviata prima. La missione è chiusa e non si può più inviare.
  - **Da fare**: nessuno dei due ha ancora una prova approvata.
- Se la prova del vincitore viene rifiutata dall'host:
  - se anche l'altro aveva già inviato una prova approvata, l'altro diventa il vincitore;
  - altrimenti, se il duello non è scaduto, torna **Da fare** per tutti e due e chi aveva perso può di nuovo inviare;
  - se il duello è già scaduto, resta chiuso senza vincitore (decisione dell'host);
  - chi ha avuto la prova rifiutata può reinviare come oggi, cioè solo prima della scadenza; la nuova prova conta con la sua nuova ora d'invio.
- Durata: se la missione ha una durata, vale per tutti e due dalla partenza del duello. Se scade senza prove approvate, nessuno vince.
- **Ora d'invio (scelta dell'assistente):** è l'ora in cui la prova viene salvata sul server (`submissions.created_at`), non il momento in cui l'invitato tocca "Invia". Con la foto, il salvataggio avviene dopo il caricamento, quindi su una rete lenta può arrivare qualche secondo dopo il tocco. Si accetta questa imprecisione: niente dati di orario dal telefono, nessun cambio allo schema delle prove.

## Proposte dell'assistente (approvate dall'host con il documento)

### Missione e modulo host

- Nel modulo della missione si aggiunge il tipo **Duello**. Valgono punti, descrizione, foto richiesta, durata, regole "Tutti / Tutti tranne / Solo".
- Per i duelli il campo `Destinatari` significa coppie:
  - **Normale**: una coppia;
  - **N a caso**: N coppie diverse, alla stessa ora;
  - **Tutti**: tutti i presenti divisi in coppie a caso; se sono dispari, uno resta fuori (a caso).
- L'approvazione automatica dei duelli vale sempre, anche se l'impostazione generale "approvazione automatica" è spenta.

### Piano della serata

- **Generazione:** ogni missione duello attiva con destinatari "Normale" produce **una riga** con **due sfidanti** scelti a caso tra gli invitati della lista; le righe "N a caso" e "Tutti" producono una riga sola, con le coppie decise alla partenza. Si rispettano le regole "Tutti / Tutti tranne / Solo".
- La stessa coppia non si ripete in due duelli, quando gli invitati lo permettono. Una persona non riceve due duelli a meno di qualche minuto l'uno dall'altro, come la regola già usata per le altre righe.
- Le due persone possono anche essere della stessa squadra.
- **Anteprima:** la riga mostra `Nome1 vs Nome2`. L'host può cambiare l'ora e ciascuno dei due sfidanti (tra gli invitati compatibili, mai la stessa persona due volte).
- Righe "N a caso" e "Tutti": le coppie si decidono alla partenza, tra i presenti di quel momento (come oggi per le righe "N a caso").
- **Sfidante assente all'ora del duello:** viene sostituito da un altro presente scelto a caso, che rispetti le regole della missione e non sia già l'avversario. Se non c'è nessun sostituto adatto, la riga aspetta. A fine fascia una riga ancora in attesa diventa `Annullata`.
- Se la missione è "Solo" con persone indicate, i duelli usano solo quelle persone: una riga aspetta se ne manca una, come le altre righe "Solo".
- **Invitato aggiunto dopo la generazione:** non riceve duelli già pianificati; può entrare nelle righe "N a caso"/"Tutti" se è presente quando partono.

### Avvisi

- Alla partenza, ciascuno dei due riceve l'avviso della missione (come le altre righe del piano), con il nome dell'avversario.
- Quando c'è un vincitore: avviso al vincitore ("Hai vinto il duello! +N punti") e all'altro ("Duello perso: X è stato più veloce").
- Se un rifiuto dell'host cambia il vincitore o riapre il duello, i due ricevono un avviso coerente con il nuovo stato.

### Classifica e punti

- Classifica, punti personali, conteggio delle missioni completate, podio e scheda invitato contano un duello **solo per il vincitore**.
- Le prove dei duelli compaiono in Revisione e nelle foto come le altre, con l'etichetta Duello e l'esito.

### Reset serata

Cancella anche i duelli, come le altre assegnazioni.

## Approcci considerati

1. **Una copia della missione per ciascuno sfidante, legate fra loro (scelto).**
   - Ogni sfidante ha una propria assegnazione individuale; le due assegnazioni sono collegate come coppia di duello.
   - Avviso, timer, invio, foto, revisione e permessi funzionano come per le missioni individuali.
   - Cambia il calcolo dei punti: un'assegnazione di duello conta solo se la sua prova approvata è la prima inviata della coppia.
   - Tocca poco codice che già funziona.
2. **Una sola assegnazione condivisa dai due, come una mini-squadra.** Scartato: oggi le missioni di squadra danno i punti a tutti i membri e ogni invitato sta in una sola squadra; andrebbe rifatta la logica delle squadre.
3. **Il primo che invia blocca il duello.** Scartato dall'host: una prova poi rifiutata lascerebbe tutti e due senza punti.

## Vincoli

- Next.js 16 con cacheComponents, Supabase (RLS, pg_cron già attivo per il piano), Vercel.
- La regola del vincitore va calcolata nel database (classifica e punti sono funzioni SQL), così vale ovunque nello stesso modo.
- Le migrazioni vanno applicate in produzione solo con l'approvazione dell'host.
- Prima dell'avvio della fase missioni non arriva nulla a nessuno (regola del piano).
- Gli invitati non possono vedere il piano né le prove dell'avversario; vedono solo il nome dell'avversario e l'esito.

## Lasciato a chi costruisce

- Schema esatto (come legare le due assegnazioni, come rappresentare la coppia nel piano).
- Come forzare l'approvazione automatica solo per i duelli.
- Come calcolare l'esito per la schermata dell'invitato senza esporre la prova dell'avversario.
- Testi esatti degli avvisi e della schermata, nello stile VV18.
- Forma della riga duello nell'anteprima del piano.

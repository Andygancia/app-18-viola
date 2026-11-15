# VV18: sezione Missioni, dettaglio e invio della prova (pezzo 4)

Riferimenti:
- scheda `VV18-specifica-layout.pdf`, sezioni 10–12 e 19;
- bozza `.superpowers/brainstorm/piece4/vv18-missioni.html`.

## Perché

Le missioni devono avere una sezione ordinata (attive, in revisione, archivio) e una pagina propria in cui svolgerle. L'invio della prova deve essere chiaro e gratificante, senza confusione sui punti.

## Decisioni prese con l'host

### Lista "LE TUE MISSIONI"

- Sottotitolo: "Tutte le tue operazioni."
- Tre filtri: ATTIVE | IN REVISIONE | ARCHIVIO, ciascuno con il numero di missioni.
- Card: categoria, titolo, punti, timer (solo se attiva), stato con testo e indicatore, freccia verso il dettaglio.
- Le missioni rifiutate che si possono ancora rifare compaiono tra le attive con "RIFIUTATA · RIPROVA".
- L'archivio contiene le missioni completate e quelle non riuscite (scadute, rifiutate e scadute, disattivate), dalla più recente.

### Dettaglio della missione attiva (`/missioni/[id]`)

Dall'alto:
- "‹ Indietro";
- categoria e numero ("MISSIONE PERSONALE #007");
- countdown grande con "TEMPO RIMANENTE";
- titolo grande e descrizione;
- "RICOMPENSA: +N PT";
- prova richiesta;
- pulsante "SCATTA LA PROVA", oppure "HO FINITO" se la missione non richiede la foto.

Per le missioni di squadra: nome della squadra e soprannomi dei compagni, con lo stato condiviso.

### Dettaglio in archivio

Mostra momento di attivazione, durata prevista, esito, punti assegnati ed eventuale foto inviata (solo la propria).

### Foto

- Si può scattare o scegliere dalla galleria.
- Dopo la scelta compare l'anteprima: titolo e timer in alto, foto grande, "INVIA PROVA" (principale) e "RIFAI FOTO".
- **L'anteprima vale come conferma:** niente riquadro "Sì, invia".
- **"HO FINITO"** (missioni senza foto) chiede ancora conferma, perché non c'è anteprima.

### Invio

- Il pulsante mostra "TRASMISSIONE IN CORSO • N%" con l'avanzamento reale e non si può premere due volte.
- **Se fallisce:** la foto resta, compare una riga "TRASMISSIONE FALLITA" e il pulsante diventa "RIPROVA INVIO".

### Animazione dopo l'invio

- Particelle viola, circa 2 secondi, poi si torna alla **Home**.
- **Approvazione automatica attiva:** "MISSIONE COMPLETATA" e "+N PT".
- **Approvazione manuale:** "PROVA TRASMESSA" e "+N PT IN ATTESA". I punti veri arrivano quando l'host approva.

### Collegamenti

"APRI MISSIONE" (Home) e "VEDI MISSIONE" (allarme) portano ora al dettaglio `/missioni/[id]`.

## Fuori da questo pezzo

Suoni, modalità movimento ridotto completa, schermata finale e classifica sbloccata animata.

## Note per chi implementa

- **Avanzamento dell'upload:** l'avanzamento reale richiede un upload con `XMLHttpRequest` verso lo Storage di Supabase, con il token dell'utente. La libreria standard non dà percentuali.
- **Esito dell'invio:** per sapere se la prova è stata approvata in automatico, l'invio deve restituire lo stato registrato dal database, che lo decide con `auto_approve`.
- **Accesso alla pagina:** il dettaglio è visibile solo per le missioni dell'utente o della sua squadra. Le altre danno "non trovata".

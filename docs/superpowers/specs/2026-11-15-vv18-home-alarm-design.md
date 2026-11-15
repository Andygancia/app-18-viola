# VV18: Home durante le missioni e allarme (pezzo 3)

Riferimenti:
- scheda `VV18-specifica-layout.pdf`, sezioni 6–9;
- bozza `.superpowers/brainstorm/38960-1794742107/content/vv18-alarm-v2.html`.

## Perché

Durante la festa le missioni devono "arrivare" come un allarme e restare in primo piano finché non scadono. La Home durante le missioni mostra la missione più urgente col suo timer, non una lista.

## Decisioni prese con l'host

### Allarme a tutto schermo

Compare quando arriva una missione mentre l'app è aperta. Contiene:
- in cima "VV18 // ALLARME ATTIVO";
- il titolo "ALLARME MISSIONE", che per le missioni di squadra diventa "ALLARME COLLETTIVO";
- un countdown grande con "TEMPO RIMANENTE" sotto;
- la card della missione con tipo, titolo, descrizione, punti e prova richiesta;
- il pulsante "VEDI MISSIONE".

### Colore unico

Tutti gli allarmi usano lo stesso colore, il fucsia/rosso `#F04DBB` delle collettive. Cambiano solo l'etichetta e l'icona:
- "MISSIONE PERSONALE", con un mirino;
- "MISSIONE SEGRETA" per le specifiche, con un lucchetto aperto;
- il nome della squadra per quelle di gruppo, con l'icona di un gruppo.

### Più missioni insieme

Se arrivano più missioni nello stesso momento, ad esempio all'avvio o con un'ondata, si mostra quella che scade prima, con "+N altre missioni in arrivo".

### Missioni perse (proposta dell'assistente, approvata)

Se l'app era chiusa, l'allarme compare alla prima apertura, una sola volta per missione.

### Home durante le missioni

- **Mini timer:** in alto, fisso, con "MISSIONE ATTIVA" e mm:ss della missione a tempo che scade prima. Cambia aspetto man mano che il tempo passa:
  - oltre 60 s: bordo viola e cifre bianche;
  - ultimo minuto: arancione `#FFBD69` con una leggera pulsazione;
  - ultimi 30 s: rosso `#FF667A` con una pulsazione più evidente;
  - ultimi 10 s: cifre più grandi.
- **Allo scadere:** compare brevemente "TEMPO SCADUTO", poi si passa alla missione successiva.
- **Card principale:** la missione più urgente, con tipo, titolo, punti e tempo rimanente, il pulsante "APRI MISSIONE" e "+N altre attive" se ce ne sono altre.
- **Contatori:** IN CORSO, FATTE (approvate) e IN REVISIONE.
- **Regole:** restano accessibili da una card richiudibile.
- **Nessuna missione attiva:** al posto della card compare "NESSUN SEGNALE ATTIVO".
- **Nessuna lista:** la lista completa delle missioni non compare più in Home, resta nella sezione Missioni.

### Destinazione dei pulsanti (proposta dell'assistente, approvata)

Finché non esiste la pagina della singola missione (pezzo 4), "APRI MISSIONE" e "VEDI MISSIONE" portano a `/missioni`, sulla missione giusta.

## Fuori da questo pezzo

Pagina di dettaglio della missione, filtri e archivio (pezzo 4); suoni e modalità movimento ridotto completa (pezzo 6); schermata finale (pezzo 5).

## Note per chi implementa

- **Missione attiva:** status `todo` o `rejected`, missione attiva, non scaduta.
- **Più urgente:** quella che scade prima tra le missioni a tempo; poi quelle senza scadenza.
- **Orologio:** il tempo si calcola sull'ora del server, come fa già il `Countdown` esistente, così ricaricare la pagina non fa ripartire il timer.
- **Missioni già viste:** si ricordano sul telefono (`localStorage`) e restano usabili anche se lo storage non è disponibile. In quel caso l'allarme può ricomparire, ma la pagina non si rompe.
- **Animazione d'ingresso:** oscuramento, glitch viola di massimo 0,5 s, poi la scritta. In tutto 1–2 s, senza lampeggi forti, e solo se il dispositivo non chiede movimento ridotto.

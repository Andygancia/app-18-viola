# Velocità con poca connessione ("pacchetto rapido")

## Perché

Nel locale della festa la connessione sarà scarsa. Oggi ogni cambio di scheda (Home, Missioni, Classifica) aspetta un giro completo fino al server, e l'app senza rete non si apre. L'host vuole che il passaggio tra le schermate sia il più veloce possibile.

## Decisione dell'host

L'host ha scelto il "pacchetto rapido" tra le due proposte. La riscrittura dell'app come "app che vive sul telefono" è scartata: troppo rischiosa a ridosso della festa.

## Approcci considerati

1. **Pacchetto rapido (scelto).** Interventi mirati su pre-caricamento, memoria delle schermate, salvataggio della parte fissa sul telefono, meno ricariche e foto stabili. Il rischio è basso e il guadagno grande.
2. **Dati della serata tutti sul telefono, aggiornati in tempo reale.** È il più veloce, ma riscrive le schermate invitato.

## Cosa deve succedere

1. **Schede istantanee.**
   - Home, Missioni e Classifica si pre-caricano in background con i loro dati, appena l'invitato apre l'app.
   - Una scheda già vista, o pre-caricata, si apre senza aspettare la rete, mostrando dati vecchi al massimo di circa 60 secondi.
2. **Dati comunque freschi.**
   - Arriva una missione, un bonus, un cambio di fase, una prova valutata: la schermata aperta si aggiorna entro pochi secondi, come oggi.
   - La memoria delle schermate non deve mai nascondere un allarme missione né far vedere punti vecchi dopo un avviso.
3. **Apertura anche con rete quasi assente.**
   - La parte fissa dell'app (programma, stili, caratteri, icone, logo) resta salvata sul telefono dopo la prima visita.
   - Se la rete manca del tutto, compare una schermata VV18 "Connessione assente" con un tasto per riprovare, al posto della pagina bianca del browser.
   - Non si salvano mai sul telefono dati personali, pagine con dati, risposte di accesso o chiamate al server.
4. **Meno ricariche automatiche.**
   - Quando l'app torna in primo piano, si aggiorna solo se è rimasta nascosta per più di 30 secondi.
   - Più avvisi arrivati insieme (entro mezzo secondo) producono una sola ricarica.
5. **Foto profilo con indirizzo stabile.** Lo stesso avatar ha lo stesso indirizzo per circa un'ora, così il telefono lo conserva invece di riscaricarlo.

## Vincoli

- **Nessuna modifica al database.**
- **Area toccata:** solo le schermate invitato e il service worker. La dashboard host si comporta come oggi.
- **Push:** le notifiche continuano a funzionare come oggi.
- **Aggiornamenti dell'app:** una nuova versione pubblicata deve arrivare ai telefoni. La parte fissa salvata si aggiorna, e non resta bloccato un programma vecchio.
- **Misura:** si confrontano i tempi di cambio scheda prima e dopo, su una build di produzione con rete simulata lenta ("4G lento"), usando solo il database locale.

## Lasciato a chi costruisce

- **Meccanismo di pre-caricamento e memoria:** quale usa Next 16, per esempio `"use cache: private"` con `prefetch={true}` sui link delle schede, oppure `staleTimes`. Decide chi costruisce, rispettando i punti 1 e 2.
- **Strategia del service worker:** dettagli tecnici e versione della cache.

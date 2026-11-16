# Scheda invitato nella dashboard

## Perché

L'host vuole vedere tutto di un invitato in un posto solo, e agire da lì senza girare tra le sezioni. La scheda si apre toccando la sua riga nella tabella Invitati.

## Decisioni dell'host

- **Apertura:** toccando la riga di un invitato nella tabella Invitati si apre la sua scheda.
- **Contenuto:** le sue missioni, le sue foto, la navetta e tutte le informazioni utili.
- **Azioni:** dalla scheda si deve anche agire, per esempio spostarlo in un'altra squadra.
- **Spostamento di squadra:** le squadre si decidono prima della serata e non si cambiano durante il gioco. Per questo lo spostamento è possibile **solo nella fase di arrivo**, e il problema dei punti non si pone.
- **Ordine dei lavori:** la pianificazione delle missioni prima della serata, con squadre create in anticipo, è un lavoro separato che viene dopo.

## Proposte dell'assistente (accettate con "fallo")

### Forma e accesso

- **Forma:** pagina a sé, `/host/guests/[id]`, con il link `← Invitati` in alto, nello stile delle altre pagine host.
- **Chi la apre:** solo l'host. Funziona per gli invitati; host e utenti Accesso non hanno scheda, e le loro righe restano come oggi.

### Sezioni, in ordine

1. **Profilo:**
   - foto, nome e soprannome, PIN;
   - ora di arrivo (`Arrivato alle …` / `Non ancora arrivato`);
   - regole lette sì/no;
   - stato dell'account (attivo o disabilitato);
   - Face ID attivo sì/no;
   - notifiche sul telefono attive sì/no.
2. **Punti:**
   - totale e posizione in classifica;
   - dettaglio tra punti missioni e punti bonus;
   - storico dei bonus con ora e punti.
3. **Squadra:** nome della squadra e compagni, oppure `Nessuna squadra`.
4. **Missioni:** individuali, speciali e di squadra, ognuna con titolo, punti e stato: da fare, in attesa di revisione, approvata, rifiutata, scaduta. Le prove si vedono qui.
5. **Foto:** le foto delle prove che ha caricato, ingrandibili toccandole.
6. **Navetta:** andata sì/no, ritorno sì/no, salito sì/no.
7. **Canzoni:** quelle proposte, con indicato se sono state suonate.

### Azioni

Le azioni riusano quelle che esistono già nella dashboard e si comportano allo stesso modo.

- **Profilo:**
  - modificare nome e PIN (la stessa modifica di oggi);
  - togliere soprannome o foto;
  - segnare o togliere la presenza;
  - disabilitare o riabilitare l'account;
  - eliminare l'invitato. Dopo l'eliminazione si torna alla tabella Invitati.
- **Squadra:** `Sposta in un'altra squadra`, con un menu delle squadre esistenti.
  - Il tasto compare solo nella fase di arrivo e solo se esistono squadre.
  - Nelle altre fasi compare la scritta `Le squadre si cambiano solo prima del gioco.`
  - Lo spostamento toglie l'invitato dalla squadra vecchia e lo mette nella nuova.
- **Missioni:** `Approva` e `Rifiuta` sulle prove in attesa; `Elimina foto` sulle foto.
- **Punti:** un piccolo modulo `Dai bonus` (punti da 1 a 1000) e `Annulla` sui bonus dello storico.
- **Navetta:** caselle Andata e Ritorno; con il viaggio effettivo Ritorno, il tasto `Segna salito` / `Annulla salito`.

### Tabella Invitati

- **Apertura della scheda:** toccando una riga di un invitato si apre la sua scheda.
- **Tasti già nella riga:** presenza, modifica e gli altri restano funzionanti e non aprono la scheda.
- **Accessibilità:** il nome è anche un link, così la scheda si apre anche da tastiera.

## Approcci considerati

- **Pagina a sé (scelto).** Si legge bene sul telefono, ha il tasto indietro del browser e si può aprire in una nuova scheda.
- **Riquadro sopra la tabella.** Su telefono è stretto e confuso con molte sezioni.

## Lasciato a chi costruisce

- **Struttura del codice:** come caricare i dati, preferibilmente in parallelo, e come organizzare i componenti.
- **Ingrandimento delle foto:** il visualizzatore va scelto, preferibilmente riusando quello della sezione Foto se esiste.

# VV18: base grafica lato invitati (pezzo 2)

Riferimenti:
- scheda `VV18-specifica-layout.pdf`, nella cartella del progetto ma fuori da git;
- bozza approvata in `.superpowers/brainstorm/*/content/vv18-base-v3.html`.

## Perché

L'app deve sembrare il "sistema segreto VV18", in nero e viola neon, e non una lista di cose da fare. Questo pezzo crea la base comune: stile, struttura di navigazione e impostazioni. I pezzi successivi (3: Home e allarme, 4: Missioni, 5: Classifica e fine, 6: suoni e movimento ridotto) costruiscono su di essa.

## Decisioni prese con l'host

- **Ambito:** riguarda solo il lato invitati (login, scelta del soprannome, Home, Missioni, Classifica). La dashboard dell'host resta com'è fino al suo redesign.
- **Accesso:** resta nome + PIN a 4 cifre creati dall'host. Le canzoni restano senza link.
- **Icone:** a linea sottile, niente emoji. Si tengono i glifi ✎ (Soprannome), ⎋ (Esci), ⌂ (Home) e ◎ (Missioni).
- **Testi:** "CONNESSO" e "IMPOSTAZIONI", senza la parola "agente".
- **Impostazioni:** si aprono come pannello dal basso, dall'ingranaggio in alto a destra. Contengono soprannome, foto profilo, notifiche, Face ID, audio ed Esci.

## Cosa contiene il pezzo 2

- **Identità visiva:**
  - palette della scheda: sfondo `#0B0711`, card `#1B1228`, card secondarie `#281A38`, viola `#A855F7`, lilla `#D8B4FE`, fucsia `#F04DBB`, testo `#F8F5FF`, testo secondario `#B8AAC8`, verde `#5EE6B1`, arancione `#FFBD69`, rosso `#FF667A`;
  - font: Space Grotesk per titoli e numeri, Inter per i testi, JetBrains Mono per le etichette di sistema;
  - bordi viola sottili, glow moderato, angoli 12–18 px.
- **Nome:** l'app si chiama VV18 nel titolo della pagina e nel manifest. Il colore del tema è `#0B0711`.
- **Login:**
  - logo VV18, "ACCESSO AL SISTEMA" e "Identificati per partecipare alla serata.";
  - campi Nome e PIN, pulsante "ENTRA NEL SISTEMA";
  - dopo l'accesso, "ACCESSO CONSENTITO / Benvenuto nel sistema VV18." per circa 1 secondo, poi la Home.
- **Scelta del soprannome:** ha lo stesso stile.
- **Struttura comune** (Home, Missioni, Classifica):
  - **header:** logo VV18, avatar e soprannome (durante le missioni anche "• N PT"), campanella degli avvisi (proposta dell'assistente) e ingranaggio;
  - **barra fissa in basso:** Home / Missioni / Classifica, con la voce attiva in viola, rispettando le aree sicure del telefono.
- **Pannello impostazioni:**
  - soprannome e foto, con la logica di salvataggio esistente;
  - notifiche, Face ID e audio come interruttori. L'audio si salva sul telefono e verrà usato nel pezzo 6;
  - Esci;
  - per l'host, il link "Area host".
- **Home:**
  - **prima delle missioni:** card pulsante "SISTEMA ATTIVO / SEGNALE IN ARRIVO..." con "Sarai avvisato quando verrà attivata una missione.", poi card Regole, Canzoni (con contatore) e "CONNESSO";
  - **durante le missioni:** il contenuto attuale (punti, missioni, regole) con il nuovo stile.
  - Il riquadro "Il tuo profilo" e gli inviti a notifiche e Face ID escono dalla Home e passano nel pannello.
- **Missioni (nuova sezione):** la lista missioni attuale, con il nuovo stile.
- **Classifica:** quella attuale con il nuovo stile. Quando è nascosta mostra un lucchetto, "CLASSIFICA BLOCCATA / I risultati verranno svelati alla fine della serata." e i punti personali.

## Fuori da questo pezzo

Mini timer e allarme a tutto schermo, filtri e dettaglio missione, animazioni di invio, podio animato, schermata finale, suoni, movimento ridotto e dashboard host.

## Approcci considerati

1. **Restyle pagina per pagina senza una struttura comune:** porta a duplicare header e barra. Scartato.
2. **Gruppo di route Next per le pagine invitati (scelto):** un layout comune con header, barra e pannello, senza cambiare gli indirizzi `/home` e `/leaderboard`. A questi si aggiunge `/missioni`.

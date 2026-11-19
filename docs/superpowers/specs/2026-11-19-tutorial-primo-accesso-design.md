# Tutorial al primo accesso (stile configurazione iPhone) — design

Data: 2026-11-19 · App: compleanno-app (VV18, "app 18 viola")

## Perché

Gli invitati entrano nell'app per la prima volta **sulla navetta**, durante il tragitto verso la festa:
qualche minuto di calma, telefono in mano, rete che va e viene. Il tutorial deve accoglierli,
far leggere davvero regole e malus, e spiegare tutte le schermate e funzioni, così alla festa
nessuno chiede "come si fa?". Stile: la configurazione di un nuovo iPhone — una schermata alla volta,
a tutto schermo, testo breve, un pulsante grande per andare avanti.

## Obiettivi

- Al primo accesso dopo il login, un percorso **obbligatorio** a schermate prima di poter usare l'app.
- Due percorsi: **Invitati** (completo) e **Accesso** (breve, per l'account autista/ingresso).
- Gli host non lo vedono.
- Funziona anche con rete debole: dopo il primo caricamento le schermate non richiedono rete,
  tranne il salvataggio del profilo e il segno "tutorial completato".
- Si può rivedere in seguito da Impostazioni, senza obbligo.

## Non obiettivi

- Nessuna guida sovrapposta alle schermate vere (scartata, vedi Approcci).
- Nessun quiz sulle regole.
- Il tutorial non si adatta alla fase della serata: spiega sempre tutte le funzioni (sulla navetta la fase è "arrivo").

## Anti-obiettivi (sarebbe un fallimento anche se funziona)

- Bloccare un invitato sulla navetta perché la rete cade a metà (perde il punto o resta su uno spinner).
- Mostrare le schermate vere vuote ("nessuna missione") e quindi spiegare poco.
- Testi lunghi da leggere: ogni schermata del giro deve stare in ~2 righe + figura.

## Approcci considerati

- **A. Schermate a scorrimento con figure disegnate (SCELTO dall'utente).** Percorso a tutto schermo, una
  figura della schermata per passo con evidenziate le parti importanti. Offline, stile Apple, può mostrare
  stati che sulla navetta non esistono (allarme missione, prova inviata, malus, classifica).
  Costo: le figure vanno aggiornate se cambia la grafica.
- **B. Guida sovrapposta alle schermate vere.** Mostra l'app vera ma sulla navetta le schermate sono
  vuote, ogni cambio scheda richiede rete, più fragile. Scartata.

## Chi lo vede e quando

| Utente | Quando | Percorso |
|---|---|---|
| Invitato (`role = 'guest'`, non host) | Dopo il login, finché `profiles.tutorial_done_at` è vuoto | Invitati |
| Accesso (`role = 'access'`) | All'apertura di `/accesso` finché `tutorial_done_at` è vuoto | Accesso |
| Host | Mai obbligatorio | Anteprima da Host · Info (vedi sotto) |

Gli invitati che hanno già un nickname ma non hanno completato il tutorial (es. telefoni della prova)
lo vedono comunque: la condizione è solo `tutorial_done_at`.

## Percorso Invitati (ordine dei passi)

Barra di avanzamento in alto (segmenti), pulsante grande "Continua" in basso, "Indietro" piccolo in alto a
sinistra (dal secondo passo), avanti anche con lo swipe orizzontale. Nessun "Salta" al primo accesso.

1. **Benvenuto** — logo VV18 animato, titolo, testo di benvenuto scritto dall'host (vedi Dati).
   Se il testo è vuoto: testo predefinito breve.
2. **Il tuo profilo** — soprannome + foto: è l'attuale `ProfileSetup` (stessa validazione, stesso salvataggio)
   inserito come passo. Si va avanti solo dopo il salvataggio riuscito. Se il nickname esiste già
   (rivisita/prova), il passo mostra i dati attuali e "Continua" va avanti senza obbligo di modifica.
3. **Regole della serata** — le stesse sezioni di Host · Info che oggi mostra la scheda "Regole della serata"
   (`getInfoSections()`), a scorrimento verticale. Pulsante "Ho letto le regole": imposta `rules_accepted_at`
   (azione esistente `acceptRules`) e va avanti.
4. **I malus** — cosa sono, l'elenco dei malus del catalogo (`MalusCatalog`) con i punti tolti, e come
   funziona: un altro invitato può segnalarti → ti arriva un pop-up → puoi **Contestare** con una nota →
   l'host decide. Se il catalogo è vuoto si mostra solo la spiegazione.
5. **Giro dell'app** — una schermata per funzione, ognuna con figura disegnata + titolo + 1–2 righe:
   1. **Home** — prima delle missioni: "Segnale in arrivo", proponi canzoni; durante: mini timer e missione attiva.
   2. **Allarme missione** — quando arriva una missione lo schermo si accende a tutto schermo con suono e vibrazione.
   3. **Missioni** — elenco con filtri, dettaglio, invio della prova (foto o testo), attesa approvazione; squadre e duelli.
   4. **Malus (scheda)** — segnalare qualcuno, "I miei malus", Contesta.
   5. **Classifica** — bloccata finché l'host non la svela; poi rivelazione dall'ultimo al primo.
   6. **Punti e notifiche** — punti nell'intestazione, pop-up BONUS, campanella delle notifiche.
   7. **Impostazioni** — tocca la tua foto/ingranaggio: soprannome, foto, punti bonus, notifiche, Face ID, audio, animazioni ridotte.
   8. **Scorri tra le schede** — swipe a destra/sinistra per cambiare scheda (figura animata, ferma se Animazioni ridotte).
6. **Resta collegato** (facoltativo) — attiva le notifiche (riusa `usePushToggle`) e Face ID se configurato;
   su iPhone fuori dalla schermata Home mostra `InstallGuide`. Pulsante secondario "Più tardi".
   **Il tutorial è segnato come completato all'arrivo su questo passo** (prima delle notifiche), perché
   l'installazione sulla Home su iPhone apre l'app con memoria separata e un nuovo login: non deve
   ripartire da capo.
7. **Fine** — "Sei pronto!" + pulsante "Inizia" → `/home`.

## Percorso Accesso

Stessa grafica, più corto:
1. **Benvenuto** — stesso testo di benvenuto (titolo diverso: "Benvenuto, staff").
2. **QR d'ingresso** — la schermata QR resta accesa: gli invitati la inquadrano per entrare.
3. **Presenti** — scheda Presenti: chi è entrato; con la navetta, solo i passeggeri della corsa.
4. **Navetta andata/ritorno** — andata: si spunta da solo con il QR (sola lettura); ritorno: tocca il nome quando sale.
5. **Fine** → `/accesso`.

Niente profilo, regole, malus o notifiche.

**"Salta" (solo Accesso, deciso dall'utente):** ogni schermata del percorso Accesso ha un "Salta" in alto a
destra che porta subito al QR, così alla porta della navetta non si fa aspettare la fila. Saltare segna il
tutorial come completato (non ricompare; si rivede da "Rivedi tutorial"). *(Chiamata mia.)*
Il blocco vale sia per `/accesso` sia per `/accesso/presenti`.

## Rivedere il tutorial

- Invitati: in Impostazioni, riga "Rivedi tutorial". Apre lo stesso percorso con una X per chiudere in
  ogni momento; il passo profilo è in sola visualizzazione con "Continua"; non riscrive `tutorial_done_at`.
- Accesso: link "Rivedi tutorial" sotto "Esci" in `/accesso`.
- Host: in Host · Info, accanto al testo di benvenuto, "Anteprima tutorial" (percorso Invitati in modalità
  rivisita, nessun salvataggio). *(Chiamata mia: serve all'host per controllare testi e malus.)*

## Dati

- Migrazione **0035**: `profiles.tutorial_done_at timestamptz null`; `event_settings.welcome_text text null`
  (stesso schema di `bonus_points_text`, 0031). L'invitato può aggiornare solo il proprio `tutorial_done_at`
  (seguire le policy esistenti su `rules_accepted_at`; preferibile un'azione server come `acceptRules`).
- `reset_evening()`: nessuna modifica. Il reset elimina già tutti i profili non host (account Accesso
  compresi), quindi i nuovi account partono con `tutorial_done_at` vuoto. *(Verificato nel codice durante il piano.)*
- Host · Info: nuova scheda "Testo di benvenuto" come "Testo Punti bonus".
- Pubblicazione: migrazione su prod prima del codice (procedura abituale), perché layout e `/accesso`
  leggono la nuova colonna.

## Dove si aggancia

- `src/app/(guest)/layout.tsx`: oggi un invitato senza nickname vede la pagina da sola e Home mostra
  `ProfileSetup`. Diventa: invitato non host con `tutorial_done_at` vuoto → si mostra il tutorial a tutto
  schermo al posto della shell (niente intestazione, schede, allarme), qualunque pagina guest sia stata aperta.
  Il ramo `ProfileSetup` di Home viene assorbito dal passo 2.
- `src/app/accesso/page.tsx` (e `/accesso/presenti`): stesso controllo per il ruolo access.
- `RulesCard` in Home resta (consultazione); il pulsante "Ho letto le regole" non comparirà più perché
  `rules_accepted_at` sarà sempre impostato dopo il tutorial.

## Rete debole (navetta)

- Tutto il contenuto (benvenuto, regole, malus, figure) arriva nel primo caricamento; le figure sono
  disegnate nel codice (JSX/SVG nello stile VV18), niente immagini da scaricare.
- Il passo corrente si salva in `localStorage` (es. `vv18-tutorial-step`, con try/catch): se l'app si chiude,
  si riprende da lì **alla riapertura con rete**. Riaprire l'app da zero senza rete porta alla pagina
  `/offline` esistente come oggi: niente lavoro sul service worker. *(Chiamata mia: con l'app aperta si
  scorre tutto anche senza rete, che è il caso tipico sulla navetta.)*
- Le uniche chiamate di rete (salva profilo, accetta regole, segna completato) mostrano un errore chiaro
  con "Riprova" e non perdono il punto.

## Lasciato al costruttore

- Disegno esatto delle figure (riusare componenti VV con dati finti dove comodo) e animazioni di passaggio
  (rispettare Animazioni ridotte / `prefers-reduced-motion`).
- Testi esatti delle schermate del giro (brevi, in italiano, tono della serata) e testo di benvenuto predefinito.
- Struttura dei componenti e test.

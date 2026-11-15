# VV18: suoni e animazioni ridotte (pezzo 6)

Riferimenti:
- scheda `VV18-specifica-layout.pdf`, sezioni 16–17;
- pagina di prova `.superpowers/brainstorm/piece6/vv18-suoni.html`, approvata dall'host.

## Decisioni prese con l'host

### Suoni

Cinque suoni brevi, generati dall'app con Web Audio (nessun file audio), identici alla pagina di prova approvata:

| Suono | Quando |
|---|---|
| allarme missione | arriva una missione personale o segreta |
| allarme collettivo | arriva una missione di squadra |
| missione completata | animazione dopo l'invio, sia "completata" sia "trasmessa" |
| tempo scaduto | il timer di una missione arriva a zero mentre l'app è aperta |
| accesso riuscito | compare "ACCESSO CONSENTITO" |

Regole:
- **Interruttore Audio:** spegne tutti i suoni. È nelle impostazioni ed esiste già.
- **Primo tocco:** i telefoni permettono di suonare solo dopo un primo tocco nell'app. Fino ad allora l'app non suona, e non mostra errori.
- **App chiusa:** suona solo la notifica di sistema.
- **Niente ripetizioni:** i suoni non si ripetono di continuo. Ogni evento suona una volta.
- **Avvisi in tempo reale:** il "ding" che suona oggi quando arriva un avviso nell'app usa lo stesso motore e rispetta l'interruttore Audio.

### Vibrazione

Gli allarmi missione fanno anche vibrare il telefono, dove il browser lo permette (Android; iPhone no). La vibrazione è indipendente dall'interruttore Audio, così l'allarme si sente anche col telefono in silenzioso.

### Animazioni ridotte

- Nelle impostazioni c'è il nuovo interruttore "Animazioni ridotte".
- All'inizio segue l'impostazione del telefono (`prefers-reduced-motion`). Quando l'invitato lo cambia, vale la sua scelta, salvata sul telefono.
- Con le animazioni ridotte non ci sono glitch, particelle, pulsazioni né ingressi animati. Restano testi e colori, con le stesse durate per le schermate a tempo (allarme, successo, sblocco).

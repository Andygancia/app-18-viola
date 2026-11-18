# Aggiungi invitato/accesso da popup — design breve

## Perché
Nella pagina Invitati (`/host/guests`) il modulo "Aggiungi invitato" occupa spazio fisso sopra le tabelle. Va nascosto e aperto solo quando serve, direttamente dalla tabella interessata.

## Cosa cambia
- Il modulo sempre visibile sparisce dalla pagina.
- Nell'intestazione della tabella Invitati, in alto a destra (cella "Azioni"), c'è un tasto **+** che apre un popup "Aggiungi invitato".
- Nello stesso punto della tabella Accessi c'è un tasto **+** che apre un popup "Aggiungi accesso".
- La sezione Accessi è sempre visibile, anche con 0 accessi (riga "Nessun accesso"), così il suo + c'è sempre.
- Il menu "Tipo" viene tolto: il ruolo lo decide il + da cui apri il popup.
- Popup: campi Nome e PIN (con "Nuovo PIN"), tasti Annulla e Aggiungi. Dopo un'aggiunta riuscita si chiude; in caso di errore resta aperto con il messaggio.

## Approcci considerati
- Riquadro che si apre sopra la tabella: scartato, hai scelto il popup.
- Popup (scelto): stesso schema del popup di Reset serata (`ResetEvening.tsx`), niente nuove librerie.

## Scelte mie
- Il + è un tasto rotondo piccolo con `aria-label` ("Aggiungi invitato" / "Aggiungi accesso").
- Il popup si chiude anche con Esc e cliccando lo sfondo scuro.
- Ogni apertura propone un PIN libero nuovo.
- Il + sta nell'intestazione della tabella (non accanto al titolo "Invitati (N)", che è sopra la navetta), così è attaccato alla tabella a cui si riferisce.

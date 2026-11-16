# Navetta: orario del ritorno, modalità automatica e nuova grafica

## Perché

- **Problema da risolvere:** con le caselle spuntate l'autista vedeva comunque "Nessun viaggio in corso". Il selettore del viaggio partiva da "Nessuna" e le caselle non lo cambiano.
- **Cosa vuole l'host:**
  - all'andata l'autista non deve fare niente: la presenza si segna da sola con il primo accesso tramite QR, e lui vede solo chi ha la casella Andata;
  - da un certo orario in poi l'autista vede solo chi torna, e segna lui chi sale;
  - la sezione nella dashboard deve essere più ordinata.

## Decisioni dell'host

- **Orario del ritorno:** l'host imposta un orario a partire dal quale l'autista vede il ritorno al posto dell'andata.
- **Comando manuale:** il selettore resta come comando manuale accanto all'orario.
- **Grafica proposta:** approvata. Un riquadro unico con lo stato attuale, l'orario, i conteggi, una tabella Nome / Andata / Ritorno / Salito e i tasti rapidi "Tutti all'andata" e "Tutti al ritorno".
- **Verifica:** va controllato che tutto funzioni dall'inizio alla fine.

## Proposte dell'assistente (accettate dall'host)

- **Selettore** `Navetta per l'autista`: `Automatico`, `Andata`, `Ritorno`, `Nessuna`.
  - `Automatico` è il valore iniziale. Prima dell'orario del ritorno vale Andata, dall'orario in poi vale Ritorno, senza orario vale sempre Andata.
  - Le altre tre opzioni forzano il viaggio a mano.
- **Orario del ritorno:** data e ora in ora italiana (Europe/Rome), perché il ritorno sarà probabilmente dopo mezzanotte. Si può anche cancellare.
- **Stato sempre visibile** in cima al riquadro, nella forma `Ora l'autista vede: ANDATA` / `RITORNO` / `NESSUN VIAGGIO`, con tra parentesi la modalità e l'orario. Esempio: `(automatico · ritorno dalle 01:30 del 17/05)`.
- **Conteggi:** `Andata {n} · presenti {p}` e `Ritorno {m} · saliti {s}`.
- **Tabella:**
  - una riga per invitato con le colonne Nome, Andata (casella), Ritorno (casella) e Salito;
  - Salito è un tasto `Segna salito` / `Annulla salito` quando il viaggio effettivo è Ritorno e l'invitato ha la casella Ritorno. Altrimenti mostra `Salito` o `—`.
- **Tasti rapidi:** `Tutti all'andata` e `Tutti al ritorno` spuntano la rispettiva casella per tutti gli invitati.
- **Passaggio al nuovo sistema:** pubblicando, il valore attuale `Nessuna` diventa `Automatico`, così funziona subito.
- **Reset serata:** riporta la modalità ad Automatico e cancella l'orario, oltre a quello che azzera già.
- **Regola dell'autista:** può segnare "salito" solo quando il viaggio **effettivo** (modalità e orario insieme) è Ritorno. Le altre regole restano invariate.
- **Pagina dell'autista:** stessa grafica di oggi. Mostra il viaggio effettivo e passa da sola al ritorno entro circa 30 secondi dall'orario, grazie all'aggiornamento automatico.

## Approcci considerati

- **Viaggio effettivo calcolato sul server da modalità e orario (scelto).** Nessun processo programmato, e funziona anche se nessuno apre la dashboard.
- **Un job programmato che cambia il viaggio all'orario.** Avrebbe più parti che possono rompersi.

## Lasciato a chi costruisce

- **Strumenti:** il selettore di data e ora e la conversione Europe/Rome ↔ UTC, gestendo bene l'ora legale.
- **Stile dei componenti:** a scelta di chi costruisce, nello stile host attuale.

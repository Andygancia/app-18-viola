# Nota facoltativa nella contestazione dei malus — design breve

## Perché
Chi contesta un malus deve poter spiegare il motivo all'host, che decide se annullare o confermare.

## Obiettivi
- In "I miei malus", toccando "Contesta" compaiono: casella "Perché lo contesti? (facoltativo)"
  (max 200 caratteri), tasto "Invia contestazione", scritta "Annulla". La contestazione parte solo con Invia.
- L'host vede "Nota della contestazione: …" in Host · Malus e nella scheda invitato.
- La nota la vede solo l'host (mai il segnalante).

## Non obiettivi
- Il pop-up MALUS resta com'è (Contesta porta a /malus).
- L'invitato non rivede la propria nota.

## Approcci
Unico sensato: colonna `contest_note` su `malus_reports` + parametro facoltativo su `contest_malus`.
Riusare `note` è escluso (è la nota del segnalante).

## Come
- Migrazione 0030: `contest_note text null check (char_length(contest_note) <= 200)`;
  `contest_malus(p_report bigint, p_note text default null)` (drop della versione a 1 argomento),
  salva `nullif(btrim(p_note), '')`. Grant come prima. Reset serata invariato (le righe vengono cancellate).
- Pubblicazione: migrazione in produzione prima del codice.

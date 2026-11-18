# Revisione (sostituisce Prove) — design

## Perché
L'host vuole un solo posto con tutto ciò che aspetta una sua decisione: prove delle missioni da approvare e contestazioni dei malus da decidere.

## Obiettivi
- La voce di menu **Prove** diventa **Revisione** (stesso URL `/host/review`, link esistenti invariati).
- Scheda **Da revisionare**: due blocchi
  1. **Missioni da approvare** — identico a oggi (foto, nota, badge duello, Approva/Rifiuta).
  2. **Contestazioni malus** — malus con stato `contested` (più vecchia contestazione prima): titolo, punti, chi l'ha ricevuto, chi l'ha segnalato (o Host), nota del malus, ora e nota della contestazione, pulsanti **Approva contestazione** (= `review_malus` `annul`) e **Respingi contestazione** (= `confirm`), con conferma.
- Scheda **Già revisionate**: prove decise (come oggi) + contestazioni decise (malus con `contested_at` non nullo e stato `annulled`/`confirmed`), con esito ("Contestazione approvata/respinta" e a chi è andata la penalità).
- Un solo contatore rosso su Revisione = prove in attesa + contestazioni aperte; il contatore su Assegna punti viene tolto.
- In Assegna punti e nella scheda invitato i pulsanti per i malus contestati usano gli stessi nomi (Approva contestazione / Respingi contestazione); per i malus attivi resta "Annulla".

## Non obiettivi
- Nessuna migrazione, nessuna nuova regola di punteggio.
- Togliere le decisioni da Assegna punti: lo storico Bonus/Malus continua a permettere di approvare o respingere le contestazioni (richiesta esplicita dell'host); cambia solo il contatore (tolto) e il nome dei pulsanti.

## Approcci
- **A (scelto):** trasformare `/host/review` in Revisione con due blocchi nella stessa scheda. Tutto visibile insieme, riuso di componenti e dati esistenti.
- B: due schede Missioni | Malus — scartato, obbliga a cambiare scheda.
- Pagina nuova lasciando Prove — scartato, due posti per la stessa cosa.

## Lasciato al costruttore
- Stile delle card malus coerente con quelle delle prove; testi delle conferme.
- Riuso di `listMalusReportsCore` (admin) e `MalusReviewButtons`.

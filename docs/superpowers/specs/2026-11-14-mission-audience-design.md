# Chi riceve cosa: destinatari delle missioni

## Perché

L'host vuole decidere, per ogni missione individuale casuale o di gruppo, a chi può arrivare.
Le scelte sono tre:
- **Tutti**, come oggi;
- **Tutti tranne…**, per escludere persone a cui la missione non va bene;
- **Solo…**, per darla di sicuro a una persona o a un gruppo di persone scelte.

## Decisioni prese con l'host

- **"Solo" è garantita:** le persone scelte ricevono la missione di sicuro, in aggiunta alle loro N missioni casuali. Le missioni "solo" escono dal sorteggio.
- **Sottosezione dedicata:** è una sottopagina di Missioni (`/host/missions/audience`, titolo "Chi riceve cosa"). Non si tocca il modulo della missione, perché la dashboard verrà riorganizzata più avanti.
- **Missioni specifiche:** restano come sono.

## Approcci considerati

1. **Campo nel modulo della missione:** tutto in un posto, ma la pagina missioni si appesantisce.
2. **Tabella invitati × missioni:** comoda per tante esclusioni, ma scomoda sul telefono.
3. **Sottopagina con una scheda per missione (scelta):** è isolata e facile da spostare nel redesign.

## Comportamento

### Missioni individuali senza ondata

- **Tutti:** come oggi.
- **Tutti tranne:** il sorteggio non la dà mai agli esclusi. Chi ha molte esclusioni può ricevere meno di N missioni se non ce ne sono abbastanza.
- **Solo:** la ricevono tutti i presenti scelti, all'avvio, con "Riassegna a chi è arrivato dopo" e quando arrivano in ritardo.

### Missioni di gruppo

- **Tutti tranne:** le squadre che contengono almeno una persona esclusa non la ricevono.
- **Solo:** la ricevono le squadre che contengono almeno una persona scelta.

### Missioni di un'ondata

- **Tutti tranne:** gli esclusi (o le loro squadre) vengono saltati, anche nel sorteggio casuale dell'ondata.
- **Solo:** l'ondata la dà ai presenti scelti (o alle loro squadre), anche se l'ondata è "a caso".
- **Arrivi in ritardo:** chi arriva dopo un'ondata "a tutti" la riceve solo se rientra nei destinatari.

### Regole generali

- **Modifiche a serata avviata:** valgono per le assegnazioni successive ("Riassegna", ritardatari, ondate non ancora lanciate). Le missioni già assegnate non vengono tolte.
- **Reset serata:** tutte le missioni tornano su "Tutti" e gli elenchi si svuotano.
- **Invitato eliminato:** esce dagli elenchi. Una missione "Solo" con elenco vuoto non arriva a nessuno; la pagina lo segnala con un avviso.

## Dati

- **Colonna `missions.audience`:** testo, valori `all | except | only`, default `all`.
- **Tabella `mission_audience`:** campi `mission_id`, `user_id`, chiave su entrambi, cancellazione a cascata su missione e profilo. RLS: solo l'host legge e scrive.
- **Ondate:** `release_wave` viene ridefinita in una nuova migrazione per applicare i filtri.

## Interfaccia

- **Sottopagina "Chi riceve cosa":** si apre con un link dalla pagina Missioni.
- **Schede:** una per ogni missione individuale e di gruppo, con:
  - titolo, tipo ed eventuale ondata;
  - scelta Tutti / Tutti tranne / Solo;
  - lista degli invitati da spuntare, che compare per "tranne" e "solo";
  - pulsante Salva.
- **Etichetta riassuntiva:** per esempio "Solo: Marco, Giulia" o "Esclusi: 2".

## Lasciato a chi implementa

Stile delle schede, struttura interna delle funzioni di assegnazione e nomi dei file.

# Piano a punti equi — design

Data: 2026-11-20

## Intento

Quando l'host genera il piano della serata, ogni invitato deve poter ottenere **lo stesso
totale di punti** dalle missioni (bonus e malus esclusi). Oggi il piano dà a tutti lo stesso
*numero* di missioni individuali, ignorando i punti: chi pesca missioni grosse può fare molti più
punti di chi pesca missioni piccole.

Regola dell'host:
- Le missioni **specifiche** di una persona escono **tutte**, sempre (già così oggi).
- Le missioni **individuali normali** (pool) servono a **compensare**: ognuno ne riceve quante
  servono per arrivare al livello comune. Chi ha tante specifiche ne riceve poche o nessuna.
- Non esiste un "totale" da impostare: conta solo l'equità tra i partecipanti.
- Se l'equità esatta non è raggiungibile, a fine serata un bottone **"Bilancia punti"** accredita
  automaticamente a ciascuno la differenza rispetto a chi ha il totale ottenibile più alto
  (es. 7 punti in meno → +7).

## Obiettivi

- Punti ottenibili uguali per tutti gli invitati del piano, quando le missioni disponibili lo
  permettono.
- Nessuna nuova impostazione: il livello comune lo ricava l'app.
- Visibilità per l'host: nella pagina del piano, i punti ottenibili di ognuno e le eventuali
  differenze.
- Rimedio a fine serata ("Bilancia punti") per le differenze rimaste.

## Non-obiettivi

- Non si cambiano i punti delle missioni (li decide l'host).
- Non si tocca l'assegnazione di missioni di gruppo, duelli, missioni "a tutti" e "a caso".
- Non si toccano classifica, bonus, malus, votazione oltre a quanto serve per il bilanciamento.

## Anti-obiettivi

- Una specifica che non esce perché "sfora" il livello: le specifiche escono sempre.
- Bilanciamento che accredita due volte se l'host preme il bottone più volte.
- Serata stravolta: con poche specifiche il numero di missioni a testa deve restare vicino a
  "missioni per giocatore".

## Cosa conta nei "punti ottenibili"

Per un invitato: somma dei `points` delle righe del piano destinate a lui (`target = 'user'`,
stato non `cancelled`), cioè:
- le specifiche (`kind = 'specific'`, target = lui);
- le individuali `recipients = 'normal'` con `audience = 'only'` che lo includono (sono
  obbligatorie come le specifiche: la loro lista è decisa dall'host);
- le individuali del pool scelte dal piano.

Esclusi (decisione dell'host / proposta accettata): missioni di gruppo (le ricevono tutte le
squadre consentite, quindi uguali), missioni "a tutti" (uguali), duelli (punti solo al vincitore,
non prevedibili), missioni "a caso" (destinatari decisi al rilascio), bonus e malus.

## Livello comune (ricavato dall'app)

```
obbligatori(g) = punti di specifiche + individuali "only" di g
base          = round(individual_per_player × media punti delle missioni del pool)
livello       = max(base, max_g obbligatori(g))
```

"Missioni per giocatore" resta in Impostazioni ma diventa l'indicazione di quanto è piena la
serata. Il livello si salva su `event_settings` (nuova colonna, es. `plan_points_level int null`)
alla generazione, così gli arrivi tardivi usano lo stesso livello.

## Approcci considerati

1. **Riempimento passo per passo** — per ogni invitato si pesca la missione meno usata che sta
   ancora nel residuo. Semplice, ma può fermarsi sotto il livello anche quando una combinazione
   esatta esiste.
2. **Ricerca della combinazione esatta** *(scelto dall'host)* — per ogni invitato si cerca,
   tra le missioni del pool a lui consentite (audience `except`), un sottoinsieme (ogni missione
   al massimo una volta) la cui somma è esattamente `livello − obbligatori(g)`; tra le
   combinazioni esatte si preferiscono quelle con missioni meno usate da altri, con scelta casuale
   tra pari. Se nessuna combinazione è esatta, si prende la somma più vicina **non superiore**
   [scelta mia, vedi sotto]; la differenza resta e si sistema con "Bilancia punti".
3. *Scartato:* modificare/scalare i punti delle missioni per pareggiare — va contro il fatto che i
   punti li decide l'host.

Dettaglio (scelta mia): si preferisce restare sotto il livello piuttosto che sopra, perché
"Bilancia punti" sa solo *aggiungere* punti a chi è sotto; chi fosse sopra alzerebbe il massimo e
costringerebbe ad accreditare tutti gli altri. Stare sotto è sempre possibile (il residuo è ≥ 0
e l'insieme vuoto somma 0).

Spareggio tra più combinazioni (scelta mia, vale anche per il ripiego "più vicina sotto"): prima
la combinazione con numero di missioni più vicino a "missioni per giocatore", poi quella con le
missioni meno usate, poi a caso.

L'ordine degli invitati è casuale; l'uso delle missioni si aggiorna man mano (come oggi in
`pickIndividualMissions`) per mantenere varietà.

Dimensioni realistiche: decine di missioni, punti piccoli → una programmazione dinamica sulla
somma (subset-sum) per invitato è istantanea.

## Arrivi tardivi

`addLateGuest` (in `src/lib/plan/manage.ts`) oggi usa `pickIndividualMissions` con
`individual_per_player`. Passa alla stessa ricerca esatta, con `livello` letto da
`event_settings` e `obbligatori` del nuovo invitato. Se il livello non è salvato (piano generato
prima di questa modifica) si ricalcola con la formula.

## Pagina del piano (host)

In `/host/plan`: un riepilogo "Punti ottenibili" con livello comune e, per ogni invitato, il
totale. Se non sono tutti uguali, un avviso con chi è sotto e di quanto, e l'indicazione che si
può aggiungere una missione e rigenerare, oppure usare "Bilancia punti" a fine serata. Una volta
partita la serata il piano non si rigenera più (`already_started`): da lì l'avviso indica solo
"Bilancia punti" (scelta mia).

## Bottone "Bilancia punti"

- **Dove** (scelta mia): pagina **Punti** dell'host (`/host/punti`), dove già vivono bonus e
  malus; visibile in fase `finished` ("a fine serata").
- **Chi partecipa** (decisione dell'host): solo gli invitati **arrivati** (`checked_in_at` non
  nullo) e attivi. Chi non si è presentato non riceve nulla e non conta per il massimo.
- **Cosa fa:** calcola i punti ottenibili di ogni partecipante dal piano **attuale**, prende il
  massimo `M` tra i partecipanti, e per ognuno con totale `T < M` accredita `M − T` punti.
- **Missioni ereditate contano** (decisione dell'host): se il motore di rilascio passa una
  missione individuale da un assente a un presente (oggi riscrive `mission_plan.user_id`), quei
  punti contano per chi l'ha ricevuta. Conseguenza accettata: se Giulia eredita 20 punti e sale a
  80, tutti gli altri presenti ricevono la differenza fino a 80.
- **Righe annullate** (`cancelled`) non contano: né per chi le aveva, né per il massimo.
- **Punti fissati alla generazione** (scelta mia): ogni riga `target = 'user'` del piano salva i
  punti della missione al momento della creazione (nuova colonna, es. `mission_plan.points int`),
  valorizzata da generazione e arrivo tardivo e mantenuta quando il motore riassegna la riga. Se
  l'host cambia i punti di una missione dopo, il bilanciamento non cambia.
- **Come accredita** (scelta mia): come riga in `bonus_points`, marcata come bilanciamento
  (nuova colonna, es. `kind text not null default 'bonus' check (kind in ('bonus','balance'))`),
  così compare nello storico punti con l'etichetta "Bilanciamento" ed entra in classifica come i
  bonus.
- **Idempotente e solo in aggiunta** (scelta mia): accredita solo la differenza ancora mancante,
  cioè `max(0, M − T − bilanciamenti già ricevuti)`; premere due volte non raddoppia, e non toglie
  mai punti già accreditati.
- **Dopo il salvataggio della serata o la classifica mostrata** (scelta mia): il bottone resta
  usabile, ma la conferma avvisa che i punti e la classifica cambieranno.
- **Notifica:** come i bonus (stesso tipo di notifica, testo "Bilanciamento punti: +N").
- I punti si accreditano a prescindere da quante missioni l'invitato ha completato: si bilancia
  il *potenziale*, come chiesto.
- Prima di accreditare mostra un riepilogo (chi riceve quanto) e chiede conferma.

## Lasciato al builder

- Algoritmo esatto della preferenza "missioni meno usate" tra le combinazioni esatte.
- Struttura della migrazione (numero 0040), RPC per il bilanciamento o logica lato server.
- Test: unit su generazione (livello, combinazioni esatte, fallback sotto il livello, audience
  `except`, invitato con specifiche oltre la base), integrazione su arrivo tardivo e bilancia
  punti (idempotenza).

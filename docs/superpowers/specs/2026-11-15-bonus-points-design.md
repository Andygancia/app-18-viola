# Punti bonus dalla dashboard

## Perché

L'host vuole dare punti a sua discrezione, oltre a quelli delle missioni, per esempio a chi vince un gioco fatto dal vivo o come sorpresa. Deve restare uno storico, così può vedere cosa ha dato e annullare un errore.

## Decisioni dell'host

- **Sezione:** la dashboard ha una sezione da cui l'host assegna punti agli invitati.
- **Storico:** ogni assegnazione resta in uno storico.
- **Pop-up:** l'invitato riceve un pop-up con scritto "BONUS" e il numero di punti ricevuti.

## Approcci considerati

1. **Tabella `bonus_points` separata (scelto).** Una riga per invitato per assegnazione. La classifica, `my_points` e il podio sommano missioni e bonus. Annullare vuol dire cancellare la riga. Il pop-up passa dagli avvisi esistenti (`notifications`, Realtime e push).
2. **Missione finta già approvata.** Sporca il conteggio delle missioni completate e la pagina Prove.
3. **Colonna di punti extra sul profilo.** Non ha storico, quindi è scartata.

## Proposte dell'assistente (accettate dall'host con "fallo")

### Assegnazione e storico

- **Solo punti positivi:** da 1 a 1000. Per correggere un errore si annulla il bonus dallo storico.
- **Uno o più invitati alla volta:** ognuno riceve gli stessi punti. Si scelgono tra gli invitati veri: `role = 'guest'`, non host, non disabilitati.
- **Storico:**
  - una riga per invitato, dal più recente: chi, quanti punti, a che ora;
  - accanto a ogni riga un tasto "Annulla", che cancella la riga e toglie i punti;
  - annullare non manda nessun avviso all'invitato.
- **Sezione:** si chiama "Bonus" nella barra della dashboard, con lo stile delle altre pagine host.

### Punteggio

- **Somma dei punti:** `leaderboard()` e `my_points()` sommano punti missione e bonus.
- **Missioni completate:** il conteggio `completed` resta solo quello delle missioni.
- **Serate salvate:** prendono i punti da `leaderboard()`, quindi includono i bonus senza altre modifiche.
- **Reset serata:** cancella tutti i bonus.
- **Account eliminato:** i suoi bonus spariscono con lui.

### Pop-up

- **Avviso:** ogni bonus crea un avviso di tipo nuovo, `bonus`, con titolo "BONUS" e testo "+N punti". Se l'app è chiusa arriva come notifica push, come gli altri avvisi.
- **App aperta:** al posto del solito riquadro compare una schermata VV18 a tutto schermo con "BONUS" e "+N PUNTI", per circa 3 secondi. Usa il suono `success` e rispetta "Animazioni ridotte". Si chiude anche toccandola.

### Sicurezza

- Solo l'host può assegnare e annullare.
- Gli invitati non leggono la tabella direttamente: vedono i bonus solo come punti nei totali e tramite il proprio avviso.

## Lasciato a chi costruisce

- **Dettagli tecnici:** la forma esatta della migrazione (0017), delle server action e dei componenti.
- **Inserimento:** se l'avviso nasce da un trigger sulla tabella o dalla server action. Dev'essere atomico rispetto all'inserimento.

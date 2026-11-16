# Piano delle missioni della serata

## Perché

L'host vuole preparare tutta la serata in anticipo: vedere già nella fase di arrivo quali missioni ci saranno, a chi andranno, le squadre e a che ora partirà ciascuna, poter correggere, e poi far partire il gioco sapendo che succederà esattamente quello. Oggi squadre e missioni individuali si decidono a caso solo quando si preme "Inizia missioni", e i destinatari delle ondate "a caso" solo quando l'ondata parte, quindi non si può vedere né correggere nulla prima.

## Obiettivi

- Un tasto **Genera missioni** produce l'**anteprima della serata**: l'elenco di tutte le missioni con orario, destinatario e squadre.
- Gli orari sono scelti dal programma dentro una **fascia oraria indicativa** impostata dall'host. L'host può poi cambiare orario e destinatario di ogni riga.
- Durante la serata ogni missione arriva al destinatario **solo alla sua ora**, con l'avviso.
- **Prima che la fase missioni sia iniziata non arriva nulla a nessun invitato**: niente missioni visibili, niente avvisi.

## Non obiettivi

- Nessun cambio a come l'invitato completa e invia una missione (prove, foto, revisione, punti).
- Nessuna pianificazione di più serate o più fasce.

## Da evitare a ogni costo

- Avvisi o missioni che arrivano agli invitati prima dell'avvio del gioco.
- Missioni duplicate per la stessa persona alla stessa ora, o missioni che non partono mai.
- Missioni assegnate a chi non c'è.

## Decisioni dell'host

- **Fascia oraria:** l'host imposta un orario indicativo di inizio e fine delle missioni, per esempio 22:00–01:00, in ora italiana.
- **Orari:** ogni riga del piano riceve un orario **scelto dal programma** dentro la fascia, che l'host può modificare.
- **Destinatari e squadre** si decidono **nell'anteprima** (non al momento), scegliendo tra **tutti gli invitati della lista**, anche chi non è ancora arrivato.
- **Destinatario assente, missioni individuali normali:** se all'ora della missione il destinatario non è presente o è disabilitato, la missione va a un altro presente scelto a caso.
- **Missioni scritte per una persona** (speciali, cioè per una persona precisa, e missioni con regola "Solo"):
  - aspettano la loro persona e partono appena arriva;
  - se a fine fascia non è ancora arrivata, la riga diventa `Annullata` ed è visibile nel piano;
  - non vengono mai date a un'altra persona.
- **Missione di squadra senza membri presenti:** aspetta il primo membro che arriva. Se a fine fascia nessuno è arrivato, diventa `Annullata`.
- **Avvisi:** l'invitato riceve l'avviso solo quando la missione gli viene assegnata, cioè alla sua ora durante la fase missioni.
- **Ondate assorbite dal piano:** la sezione Ondate sparisce dal menu. Le missioni oggi dentro un'ondata entrano nel piano come missioni "a tutti" o "a N persone a caso", all'orario dell'ondata se ne aveva uno.
- **Squadre fisse:** si decidono prima della serata e non si cambiano durante il gioco. Lo spostamento di squadra resta solo in fase di arrivo, come nella scheda invitato già pubblicata.

## Proposte dell'assistente (accettate dall'host con "va bene")

### Generazione

- **Individuali:**
  - ogni invitato della lista (ruolo invitato, non host, non disabilitato) riceve `individual_per_player` missioni individuali, scelte a caso tra quelle attive;
  - si rispettano le regole "Tutti / Tutti tranne / Solo", come fa oggi l'avvio del gioco;
  - le missioni "Solo" vanno sempre alle persone indicate.
- **Di squadra:** si creano le squadre, a caso, con la dimensione impostata e rispettando le esclusioni come oggi. Ogni squadra riceve ogni missione di squadra attiva, ogni squadra a un orario diverso.
- **Speciali**, cioè per una persona precisa: una riga per quella persona.
- **Ondate esistenti:** le missioni delle ondate esistenti diventano righe con destinatario "Tutti" (ondata "a tutti") oppure "N persone a caso" (ondata "a caso"), all'orario programmato dell'ondata se compreso nella fascia, altrimenti a un orario casuale nella fascia.
- **Orari:**
  - casuali dentro la fascia, distribuiti in modo che la serata non abbia buchi lunghi né mucchi;
  - la stessa persona o la stessa squadra non riceve due missioni a meno di qualche minuto l'una dall'altra, quando la fascia lo permette;
  - gli orari si arrotondano al minuto.
- **Rigenera** rifà tutto il piano, squadre comprese, dopo una conferma, e cancella le modifiche manuali.
- **Quando si genera:** si può generare e rigenerare solo nella fase di arrivo.

### Anteprima e modifiche (dashboard)

- **Sezione:** una nuova sezione **Piano** nella dashboard, al posto di Ondate.
- **In cima:** la fascia oraria (inizio e fine, data e ora in ora italiana) e i tasti `Genera missioni` / `Rigenera`.
- **Elenco:**
  - in ordine di orario, con ora, titolo della missione, destinatario (nome e soprannome, nome della squadra, `Tutti` o `N a caso`) e stato (`In programma` / `Partita`);
  - ogni riga si può modificare: ora, e destinatario scelto tra gli invitati o le squadre compatibili.
- **Riepilogo:** le squadre con i loro membri e i conteggi (missioni per persona, per squadra).
- **Invitato aggiunto dopo la generazione:** viene messo nella squadra più piccola e riceve le sue missioni individuali a orari casuali nella parte di fascia non ancora passata, sia in fase di arrivo sia durante il gioco. Questo sostituisce l'attuale "arrivato in ritardo" per le missioni individuali.

### Durante il gioco

- **Partenza:** "Inizia missioni" non assegna più tutto subito. Ogni riga parte alla sua ora, e alla partenza nascono la missione vera e l'avviso al destinatario.
- **Invitati raggiunti:**
  - una riga "Tutti" raggiunge tutti i presenti in quel momento;
  - una riga "N a caso" raggiunge N presenti scelti a caso in quel momento.
- **Partenza in ritardo:** se il gioco parte in ritardo, le righe con l'orario già passato partono subito.
- **Destinatario non presente:**
  - una riga individuale normale il cui destinatario non è presente (non arrivato) o è disabilitato va a un altro presente scelto a caso, rispettando le regole della missione;
  - se non c'è nessun presente adatto, aspetta;
  - le righe speciali e "Solo" aspettano sempre la loro persona (vedi Decisioni).
- **Missione di squadra:** parte se almeno un membro della squadra è presente, altrimenti aspetta.
- **Righe in attesa:** possono partire anche dopo la fine della fascia, finché non vengono annullate. Le righe speciali, "Solo" e di squadra ancora in attesa a fine fascia diventano `Annullata`.
- **Stati di una riga:** `In programma`, `In attesa` (ora passata ma destinatario assente), `Partita`, `Annullata`.
- **Righe già partite** non cambiano più. Quelle non ancora partite si possono ancora modificare durante il gioco.
- **Durata:** quella impostata nella missione vale dalla partenza della riga, come oggi.
- **Avviso di avvio:** l'avviso "Le missioni sono iniziate!" all'avvio resta.

### Reset serata

Cancella anche il piano e la fascia oraria.

## Scelte dell'assistente dopo la revisione (comunicate all'host, che non le ha contestate)

- **"Tutti" e "N a caso" diventano una proprietà della missione:**
  - nel modulo della missione, `Destinatari: Normale / Tutti / N persone a caso` sostituisce la scelta dell'ondata;
  - una migrazione converte le ondate esistenti in questa proprietà, e l'orario programmato dell'ondata diventa l'orario suggerito della missione;
  - nell'editor del piano una riga non cambia modalità: si cambiano solo ora e, per le righe a persona o a squadra, il destinatario.
- **"Inizia missioni" senza piano generato:**
  - l'app genera il piano da sola e parte;
  - se manca la fascia, usa da adesso alle prossime 3 ore;
  - la pagina Fasi mostra un avviso se il piano non è stato generato.
- **Piano non aggiornato:**
  - se dopo la generazione cambiano missioni, regole o impostazioni, il piano non si aggiorna da solo; finché il gioco non è partito compare l'avviso `Piano non aggiornato: rigenera`;
  - una riga la cui missione nel frattempo è stata disattivata o eliminata non parte e diventa `Annullata`;
  - se il destinatario è ora escluso dalle regole della missione, si applica la regola del destinatario assente.
- **Rigenera:** bloccato appena è partita almeno una riga.
- **Ritorno alla fase di arrivo durante il gioco:** sospende le partenze, perché il job agisce solo nella fase missioni. Le righe già partite restano.
- **Missioni di squadra "Tutti" / "N a caso":** "Tutti" parte per tutte le squadre insieme, "N a caso" per N squadre. È un'eccezione a "ogni squadra a un orario diverso".
- **Avvisi:**
  - la partenza di una riga manda l'avviso a ciascun destinatario con `notify_users` (oggi le missioni individuali e di squadra non lo mandano);
  - le speciali mantengono il loro avviso;
  - il vecchio job `release-due-waves` va disattivato.

## Approcci considerati

1. **Piano separato più un orologio nel database che fa partire le righe (scelto).**
   - Le righe del piano stanno in una tabella propria. Un job ogni minuto (pg_cron, già usato oggi per le ondate) crea le assegnazioni vere delle righe arrivate alla loro ora, e solo nella fase missioni.
   - Gli avvisi nascono come oggi alla creazione dell'assegnazione.
   - Prima dell'avvio non esiste nessuna assegnazione, quindi non può arrivare nulla.
2. **Creare subito le assegnazioni vere e nasconderle fino all'ora.** Scartato: tocca tutte le schermate e le regole di sicurezza che leggono le missioni, e gli avvisi partono già alla creazione.
3. **Riusare le ondate, una per riga.** Scartato: centinaia di ondate, e i destinatari "a caso" delle ondate si scontrano con quelli decisi prima.

## Vincoli

- Il piano è visibile e modificabile solo dall'host. Gli invitati non possono leggerlo.
- Next.js 16 con cacheComponents, Supabase (RLS, pg_cron già attivo), Vercel.
- Le migrazioni vanno applicate in produzione solo con l'approvazione dell'host.
- Le missioni partite e il punteggio funzionano come oggi: la classifica e il resto leggono le assegnazioni.
- Gli avvisi push e in-app usano il sistema esistente.

## Lasciato a chi costruisce

- Schema delle tabelle, funzione di partenza e job.
- Algoritmo di distribuzione degli orari.
- Forma esatta della sezione Piano, nello stile host.
- Come mostrare le righe "a caso" nell'anteprima.

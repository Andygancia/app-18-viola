# Malus segnalati dagli invitati — design

Data: 2026-11-17 · Stato: in approvazione

## Perché

Nuova meccanica di gioco per la serata: oltre a guadagnare punti con missioni e bonus, gli invitati possono **perderli** trasgredendo regole precise. Sono gli invitati stessi a fare da "arbitri" segnalandosi a vicenda dall'app; l'host non deve sorvegliare tutto, ma tiene l'ultima parola e può ricontrollare in seguito. Il gioco deve restare leggero e divertente: deterrenti economici (in punti) contro le segnalazioni false e le contestazioni pretestuose, anonimato per non creare attriti tra amici.

## Obiettivi

- L'host definisce un **catalogo di malus** (nome + punti negativi, diversi per gravità), visibile agli invitati sotto le regole.
- Un invitato **segnala** un altro invitato per un malus del catalogo; il malus **vale subito** (punti tolti all'istante).
- La segnalazione è **anonima** per gli invitati; solo l'host vede chi ha segnalato.
- Chi riceve un malus può **contestarlo** una volta dall'app.
- L'host rivede le segnalazioni e può **annullarle** o **confermare** quelle contestate, con penalità automatiche.

## Non obiettivi

- Nessun limite al numero di segnalazioni per persona (scelto esplicitamente: il deterrente è la penalità).
- Nessuna foto/prova allegata (solo nota testuale facoltativa).
- Nessuna votazione tra invitati, nessuna approvazione preventiva.
- Nessuna segnalazione fuori dalla fase missioni.

## Anti-obiettivi (sarebbe un fallimento anche se "funziona")

- Un invitato riesce a scoprire chi l'ha segnalato (da UI, API o realtime). *Eccezione accettata dall'host*: quando l'host annulla una segnalazione, la penalità al segnalante è immediata, quindi con la classifica visibile si può dedurre il segnalante confrontando i totali. Scelto consapevolmente per semplicità.
- Un invitato riesce a togliere punti in modo incontrollato aggirando il blocco dei 5 minuti (es. richieste parallele).
- Si rompono bonus, missioni, classifica o Reset serata che oggi funzionano.

## Regole di gioco (decise con l'host)

| Evento | Effetto sui punti |
|---|---|
| Segnalazione accettata | Bersaglio: −P (P = punti del malus al momento della segnalazione) |
| Host **annulla** il malus (contestato o no) | Bersaglio: torna +P (il malus non conta più) · Segnalante: **−P** di penalità |
| Host **conferma** un malus contestato | Malus resta · Bersaglio: **ulteriori −P** di penalità per contestazione respinta |
| Contestazione mai rivista | Malus resta, nessuna penalità aggiuntiva |
| Malus assegnato direttamente dall'host | Bersaglio: −P, nessun segnalante; se annullato nessuna penalità a nessuno |

Altre regole:
- **Blocco doppioni**: stesso bersaglio + stesso malus entro **5 minuti** dall'ultima segnalazione valida (non annullata) → rifiutata con "Già segnalato, grazie!". Vale per tutti i malus. Deve essere atomico lato database.
- Non ci si può segnalare da soli. Solo invitati attivi (role guest, non host, non disabilitati) possono segnalare ed essere segnalati.
- Si segnala solo con fase = `missions`.
- Una segnalazione si contesta **una volta sola**, solo dal bersaglio, solo finché è nello stato "valida".
- Annullamento e conferma sono definitivi (nessun "ripristina").
- Tutte le penalità (segnalazione falsa e contestazione respinta) si applicano **subito** (decisione host).
- *Scelta mia*: il bersaglio può contestare solo in fase `missions`; l'host può annullare/confermare in **qualsiasi fase**, anche dopo `finished`. Se esiste già una serata salvata (`saved_evening_guests`, copiata da `leaderboard()` in `src/lib/evenings/save.ts`), la pagina /host/malus avvisa che la modifica non aggiorna la serata salvata.
- *Scelta mia*: i totali possono andare sotto zero (nessun minimo). `pointsBreakdown` in `src/lib/guests/detail.ts` oggi ricava i punti missione come totale − bonus con minimo 0: va aggiornato per separare missioni, bonus, malus e penalità.
- Un malus assegnato dall'host, se contestato e poi confermato, applica comunque la penalità di contestazione al bersaglio.

## Approcci considerati

- **A. Funzione a sé (scelto).** Tabelle nuove per catalogo e segnalazioni; penalità come righe dedicate; classifica e punti estesi. Unico che garantisce anonimato, blocco 5 minuti e regole di annullamento lato DB senza toccare bonus.
- **B. Bonus con punti negativi.** Scartato: segnalante, stati, contestazione e penalità non entrano nel modello `bonus_points`; rischio di rompere Storico/Annulla dei bonus.
- **C. Malus come sezioni delle regole.** Scartato: `info_sections` è testo libero; mescolarci dati di gioco rende fragili editor e calcolo punti, e le segnalazioni andrebbero comunque costruite come in A.

## Design

### Dati (nuova migrazione, numero successivo all'ultima: 0028)

- `malus_types`: id, title (testo breve), points (int positivo 1–1000, mostrato come negativo), position, created_at. Gestito solo dall'host.
- `malus_reports`: id, target_id (profilo), reporter_id (profilo, **null** se assegnato dall'host), malus_type_id, title e points **copiati** al momento della segnalazione (modificare o cancellare il catalogo non cambia le segnalazioni passate), note (facoltativa, lunghezza limitata), status (`active` | `contested` | `confirmed` | `annulled`), created_at, contested_at, reviewed_at.
- Penalità: righe derivate dalla segnalazione (es. tabella `malus_penalties` con report_id, user_id, points, reason `false_report` | `rejected_contest`), oppure calcolate dallo stato — scelta del costruttore, purché i totali siano corretti e annullare/confermare sia atomico.
- Tutte senza accesso diretto da anon/authenticated (come `bonus_points`); accesso solo via funzioni `security definer` e query server con service role.

### Funzioni database

- `report_malus(target, malus_type, note)` — invitato autenticato; controlla fase, ruoli, auto-segnalazione, blocco 5 minuti (con lock per evitare doppioni in parallelo), inserisce, notifica il bersaglio.
- `host_assign_malus(targets[], malus_type, note)` — solo host/service role, nessun segnalante, notifica.
- `contest_malus(report)` — solo il bersaglio, solo se `active`.
- `review_malus(report, decision)` — solo host: `annul` (da `active` o `contested`; crea penalità al segnalante se esiste) o `confirm` (solo da `contested`; crea penalità di contestazione al bersaglio).
- `leaderboard()` e `my_points()`: ridefinite (stessa firma, partendo dall'ultima definizione esistente — `leaderboard()` è in `0023_duel.sql`) per sottrarre malus in stato `active`/`contested`/`confirmed` e tutte le penalità.
- `reset_evening()`: ridefinita per svuotare segnalazioni e penalità (il catalogo **resta**, come le missioni).
- Lettura per l'invitato: funzione che restituisce i **propri** malus ricevuti (titolo, punti, nota, ora, stato) **senza** reporter_id.
- Nuovi tipi di notifica (`malus`, e se utile `malus_reviewed` per avvisare l'esito al bersaglio e al segnalante penalizzato) aggiunti al check di `notifications.kind`.

### Invitato

- **Quarta scheda "Malus"** nella barra in basso (Home / Missioni / Malus / Classifica).
  - Catalogo malus (nome + punti) sempre visibile.
  - Modulo **Segnala**: scelta invitato (con avatar/nickname, escluso sé stesso), scelta malus, nota facoltativa, invio. Disabilitato fuori dalla fase missioni con messaggio chiaro. Esiti: "Segnalazione inviata", "Già segnalato, grazie!".
  - **I miei malus**: lista dei malus ricevuti con stato (valido / contestato / confermato / annullato) e pulsante **Contesta** sui validi.
- Il catalogo compare anche in fondo a "Regole della serata" (RulesCard).
- Chi riceve un malus vede un **avviso a schermo intero rosso** "MALUS −P · titolo", come l'overlay BONUS, con pulsante Contesta.
- I punti nell'header e in classifica riflettono subito il malus.

### Host

- **Catalogo** nella pagina Info e regole: blocco "Malus" per aggiungere/modificare/eliminare voci (nome, punti, ordine).
- **Pagina /host/malus** (voce nel menu host):
  - In cima le **contestate** (con Annulla / Confermo), poi lo storico completo: bersaglio, segnalante (o "Host"), malus, punti, nota, ora, stato; pulsante **Annulla** sulle valide.
  - Modulo per **assegnare un malus** direttamente a uno o più invitati.
- Scheda invitato (/host/guests/[id]): sezione malus ricevuti/penalità e totale coerente con la classifica.

## Lasciato al costruttore

- Struttura esatta delle penalità (tabella vs calcolo), nomi delle funzioni, layout preciso delle schermate nello stile VV18.
- Se avvisare l'host in tempo reale delle nuove contestazioni (badge contatore va bene).
- Testi esatti dei messaggi.
- Verificare ogni punto che oggi somma i punti (classifica proiettore, podio, schermata finale, serate salvate) e includere i malus.

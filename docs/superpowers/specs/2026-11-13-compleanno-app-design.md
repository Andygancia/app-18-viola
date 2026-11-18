# App Compleanno — Design

Data: 2026-11-13

## Sito o app?

**Web app mobile-first (PWA), non un'app nativa.**

- Un'app nativa iOS richiede l'Apple Developer Program (99 $/anno) e la revisione dell'App Store; su Android serve comunque far installare un APK. Per una serata singola non ha senso.
- Una web app si apre direttamente dal QR code con la fotocamera di qualsiasi telefono (iOS e Android), non richiede installazione e può essere aggiunta alla schermata Home come icona (PWA).
- Fotocamera per le foto prova: funziona dal browser tramite `<input type="file" accept="image/*" capture="environment">`.

## Infrastruttura (costo 0 €)

| Componente | Servizio | Piano gratuito |
|---|---|---|
| Frontend + server actions | **Vercel** (Hobby) | Gratis, HTTPS, dominio `*.vercel.app` |
| Database Postgres, autenticazione, storage foto, realtime | **Supabase** (Free) | 500 MB DB, 1 GB storage, 200 connessioni realtime |

Nota: i progetti Supabase gratuiti vengono messi in pausa dopo 7 giorni di inattività. Va riattivato (o semplicemente usato) nei giorni prima della festa.

## Attori

- **Host** (organizzatore): uno o pochi account con `is_host = true`.
- **Invitato**: creato dall'host, entra dal QR code con nome + PIN.

## Fasi della serata

Un'unica impostazione globale `phase`:

1. `arrival` — sulla navetta. Gli invitati entrano con nome + PIN, leggono regole/spiegazioni, propongono canzoni.
2. `missions` — avviata dall'host all'arrivo. Vengono assegnate le missioni e si possono inviare le prove.
3. `finished` — l'host chiude la serata; niente più invii; classifica finale.

Il cambio fase arriva in tempo reale sui telefoni degli invitati (Supabase Realtime), con fallback al refresh della pagina.

## Fase 1: invitati, accesso e presenza

*(Rivisto il 2026-11-13: niente più registrazione libera; gli invitati li crea l'host.)*

- **L'host crea gli invitati** dalla dashboard: per ognuno scrive il **nome** (unico, es. "Marco R.") e l'app propone un **PIN casuale di 4 cifre**, diverso per ogni invitato, che l'host può cambiare. L'host vede in ogni momento nome e PIN di tutti (per comunicarli a voce o su un biglietto), può modificarli o eliminare un invitato.
- Il QR code punta a `https://<app>/login`. L'invitato scrive **nome + PIN**: se corrispondono entra nel profilo che l'host gli ha assegnato. Il confronto del nome ignora maiuscole, spazi in più e accenti.
- **Il primo accesso è il check-in**: `checked_in_at` viene impostato al primo login riuscito. L'host può anche segnare/annullare la presenza a mano. Chi entra dopo l'avvio delle missioni le riceve al primo accesso.
- Protezione dai tentativi: dopo 5 PIN sbagliati per lo stesso nome, quel nome è bloccato per 5 minuti ("Troppi tentativi, riprova tra qualche minuto").
- La password Supabase non è il PIN in chiaro: è derivata da username interno + PIN con un segreto solo server (`PIN_PEPPER`, HMAC-SHA256, troncato a 32 caratteri esadecimali per il limite di 72 byte di bcrypt), e `profiles.username` non è leggibile dagli utenti, così il PIN non si può provare direttamente su Supabase Auth saltando il blocco. La registrazione pubblica di Supabase è disattivata.
- Lo stesso login nome + PIN vale per l'host. Il primo account host si crea con uno script (`npm run create-host`), descritto nel README.
- **Accesso con Face ID / Touch ID / impronta (opzionale):** dopo il primo accesso, se il telefono lo supporta, l'app propone di creare una passkey (WebAuthn). Gli accessi successivi da `/login` avvengono con un tocco. Nome + PIN resta sempre disponibile. Il dato biometrico non lascia mai il telefono.
- Dopo l'accesso l'invitato vede le sezioni informative (regole e spiegazioni, testi definiti in seguito dall'host e modificabili dalla dashboard) e deve confermare "Ho letto le regole".
- Proposte canzoni: titolo, artista, link opzionale. Massimo 3 per invitato (configurabile). L'host le vede tutte e può segnarle come suonate.

## Fase 2: missioni

Tre tipi:

- **Individuali**: l'host prepara un pool. All'avvio della fase ogni invitato riceve N missioni (default 3) estratte a caso, distinte, distribuite in modo che ogni missione del pool sia usata un numero di volte il più uniforme possibile.
- **Specifiche**: l'host le crea per un invitato preciso (anche prima dell'avvio). Diventano visibili all'avvio.
- **Di gruppo**: all'avvio gli invitati vengono divisi a caso in gruppi di dimensione circa G (default 4, dimensioni che differiscono al massimo di 1). Ogni gruppo riceve tutte le missioni di gruppo attive. Basta che un membro invii la prova; i punti vanno a ogni membro.

Chi entra per la prima volta dopo l'avvio riceve subito le sue missioni individuali e viene inserito nel gruppo più piccolo.

### Verifica (fattibilità)

Fattibile e gratuita:

- La prova è una **foto** scattata dal telefono, ridimensionata nel browser (lato lungo max 1600 px, JPEG qualità 0.8, circa 200–400 KB) e caricata su Supabase Storage in un bucket privato. 1 GB basta per migliaia di foto.
- L'invio crea una **submission** in stato `pending`. L'host ha una coda di revisione con le foto e approva/rifiuta. Solo le approvate danno punti. Un rifiuto permette di reinviare.
- Opzione `auto_approve`: se attiva, gli invii sono approvati subito (l'host può comunque rifiutarli dopo). Utile se le revisioni diventano troppe.
- Una missione può avere `requires_photo = false`: l'invitato preme "Fatto" e l'host conferma.

### Missioni a tempo

- Ogni missione può avere una **durata** in minuti (opzionale) e/o una **scadenza fissa** (orario, opzionale).
- La scadenza di un'assegnazione è `min(momento in cui la missione arriva all'invitato + durata, scadenza fissa)`. Chi riceve la missione più tardi (ritardatari) ha comunque la durata intera, salvo la scadenza fissa.
- Dopo la scadenza il database rifiuta gli invii (il controllo usa l'ora del server, non quella del telefono). Una prova inviata in tempo resta valida anche se l'host la approva dopo.
- Nella card c'è un conto alla rovescia, rosso negli ultimi 2 minuti; scaduta la missione mostra "Scaduta".

### Ondate di missioni

- L'host prepara prima delle **ondate**: gruppi di missioni (individuali o di gruppo) non assegnate all'avvio.
- Un'ondata parte **a mano** ("Lancia ora") oppure **a un orario programmato** (job `pg_cron` ogni minuto in Supabase, gratuito).
- Destinatari: **tutti** oppure **N a caso** (N invitati per le missioni individuali, N squadre per quelle di gruppo).
- Ogni missione dell'ondata va a ogni destinatario. Chi arriva dopo il lancio di un'ondata "per tutti" la riceve comunque.

## Notifiche

- **App aperta:** avviso a comparsa con suono breve (dopo la prima interazione con la pagina) e vibrazione dove supportata (Android).
- **App chiusa:** notifiche push Web Push (libreria `web-push`, chiavi VAPID, gratuito).
  - Android/Chrome: funzionano dal browser.
  - iPhone: solo da iOS 16.4 e solo se l'app è aggiunta alla schermata Home e aperta da lì. L'app mostra agli utenti iPhone una guida in 3 passi (Condividi → Aggiungi a Home → apri l'icona e attiva le notifiche). Lì serve un nuovo login (PIN o Face ID), perché l'app installata non condivide la sessione con Safari.
- Chi non attiva le notifiche vede comunque tutto aprendo l'app; c'è anche una campanella con lo storico.
- Eventi notificati: missioni iniziate, nuova ondata, nuova missione specifica dopo l'avvio, mancano 5 minuti alla scadenza di una missione non ancora inviata, prova approvata/rifiutata, classifica svelata.

## Punti e classifica

- Ogni missione ha `points > 0`.
- Punteggio invitato = somma dei punti delle submission approvate delle sue missioni individuali/specifiche + delle missioni dei gruppi di cui fa parte.
- La classifica è visibile all'host sempre; agli invitati solo se l'host attiva `leaderboard_visible` (es. reveal a fine serata).

## Salva serata e reset serata

*(Aggiunto il 2026-11-13.)*

- **Salva serata:** l'host dà un nome e una data alla serata; l'app salva un'istantanea con, per ogni invitato, nome, orario di arrivo (o "non arrivato"), punti, missioni completate e posizione in classifica, più una copia di tutte le foto delle prove (anche le rifiutate) in un bucket a parte che il Reset serata non tocca; il dettaglio della serata le mostra in una galleria con download zip, ed eliminare la serata elimina anche le sue foto. Le serate salvate si consultano in una pagina "Serate salvate" della dashboard (elenco + dettaglio). Il salvataggio non cambia nulla della serata in corso.
- **Reset serata:** azzera la serata per ripartire da capo. Cancella invitati e i loro account (tranne gli host), PIN, canzoni, foto e prove, squadre, assegnazioni, punti, notifiche, passkey e iscrizioni push degli invitati, e le missioni specifiche (sono legate a invitati che non esistono più). Riporta la fase ad "arrivo", nasconde la classifica, rimette le ondate "da lanciare" (senza orario). Tiene missioni individuali e di gruppo, ondate, regole/spiegazioni, impostazioni e le serate salvate.
- Il reset chiede una doppia conferma: l'host deve scrivere `RESET`; la finestra ricorda di salvare prima la serata.

## Dashboard host

Sezioni: Invitati (crea/modifica nome e PIN, presenza, regole lette, punteggio), Canzoni, Info/Regole (editor), Missioni (pool, specifiche, di gruppo, durata/scadenza), Ondate (prepara, lancia ora, programma), Revisione prove, Classifica, QR code, Impostazioni (fase, N, G, limiti, auto-approve, visibilità classifica), Serate salvate, Salva serata, Reset serata.

## Fuori scope

Passkey come unico metodo di accesso (sostituire il PIN), più eventi contemporanei, notifiche via SMS/email, bonus di punti per la velocità, voti sulle canzoni, integrazione Spotify, chat.

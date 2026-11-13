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
- **Invitato**: si registra dal QR code.

## Fasi della serata

Un'unica impostazione globale `phase`:

1. `arrival` — sulla navetta. Gli invitati si registrano, leggono regole/spiegazioni, propongono canzoni.
2. `missions` — avviata dall'host all'arrivo. Vengono assegnate le missioni e si possono inviare le prove.
3. `finished` — l'host chiude la serata; niente più invii; classifica finale.

Il cambio fase arriva in tempo reale sui telefoni degli invitati (Supabase Realtime), con fallback al refresh della pagina.

## Fase 1: registrazione e presenza

- Il QR code punta a `https://<app>/join?code=<JOIN_CODE>`. Il codice impedisce a chi non ha il QR di registrarsi.
- L'invitato sceglie **nome visualizzato**, **username** e un **PIN di 6 cifre**. Niente email: l'account è creato lato server con un'email fittizia derivata dallo username, così l'invitato può rientrare da un altro telefono con username + PIN.
- La registrazione **è** il check-in: `checked_in_at` viene impostato alla creazione. L'host può anche segnare/annullare la presenza a mano.
- **Accesso con Face ID / Touch ID / impronta (opzionale):** dopo la registrazione, se il telefono lo supporta, l'app propone di creare una passkey (WebAuthn). Gli accessi successivi da `/login` avvengono con un tocco, senza PIN. Username + PIN resta sempre disponibile (browser interni delle app QR, navigazione privata, telefoni vecchi). Il dato biometrico non lascia mai il telefono.
- Dopo la registrazione l'invitato vede le sezioni informative (regole e spiegazioni, testi definiti in seguito dall'host e modificabili dalla dashboard) e deve confermare "Ho letto le regole".
- Proposte canzoni: titolo, artista, link opzionale. Massimo 3 per invitato (configurabile). L'host le vede tutte e può segnarle come suonate.

## Fase 2: missioni

Tre tipi:

- **Individuali**: l'host prepara un pool. All'avvio della fase ogni invitato riceve N missioni (default 3) estratte a caso, distinte, distribuite in modo che ogni missione del pool sia usata un numero di volte il più uniforme possibile.
- **Specifiche**: l'host le crea per un invitato preciso (anche prima dell'avvio). Diventano visibili all'avvio.
- **Di gruppo**: all'avvio gli invitati vengono divisi a caso in gruppi di dimensione circa G (default 4, dimensioni che differiscono al massimo di 1). Ogni gruppo riceve tutte le missioni di gruppo attive. Basta che un membro invii la prova; i punti vanno a ogni membro.

Chi si registra dopo l'avvio riceve subito le sue missioni individuali e viene inserito nel gruppo più piccolo.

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

## Dashboard host

Sezioni: Invitati (presenza, regole lette, punteggio), Canzoni, Info/Regole (editor), Missioni (pool, specifiche, di gruppo, durata/scadenza), Ondate (prepara, lancia ora, programma), Revisione prove, Classifica, QR code, Impostazioni (fase, join code, N, G, limiti, auto-approve, visibilità classifica).

## Fuori scope

Passkey come unico metodo di accesso (sostituire il PIN), più eventi contemporanei, notifiche via SMS/email, bonus di punti per la velocità, voti sulle canzoni, integrazione Spotify, chat.

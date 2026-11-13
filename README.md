# Festa — app per la festa di compleanno

App web (non nativa) per gli invitati alla festa: accesso con nome e PIN, regole, canzoni richieste,
missioni individuali e di gruppo con prove fotografiche, missioni a tempo, ondate di missioni,
classifica. Tutta l'interfaccia è in italiano; funziona su Safari iOS e Chrome Android e si può
aggiungere alla schermata Home come una vera app (PWA).

**Struttura:** Next.js 16 (ospitato su Vercel, piano Hobby) + Supabase (database, login, storage foto,
aggiornamenti live; piano Free). Costo totale: 0 €.

- `src/app` — pagine (`/login`, `/home`, `/leaderboard`, area host in `/host/...`)
- `supabase/migrations` — schema del database (`0001`–`0010`)
- `supabase/seed.sql` — dati iniziali (impostazioni, missioni di esempio, sezioni Info)
- `public/manifest.webmanifest` e icone — installazione "Aggiungi a Home"
- `scripts/generate-icons.mjs` — rigenera le icone (`node scripts/generate-icons.mjs`)

---

## 1. Sviluppo locale

Requisiti:

- Node.js 20 o superiore (da https://nodejs.org, oppure già in `~/.local/node`: in tal caso aggiungi
  `~/.local/node/bin` al `PATH` della sessione di terminale)
- Docker Desktop **acceso** (serve a Supabase in locale)

Passi:

```bash
npm install
npx supabase start          # la prima volta scarica le immagini: può richiedere 10+ minuti
npx supabase status -o env  # mostra URL e chiavi locali
```

Crea il file `.env.local` nella cartella del progetto (non viene committato) con questi valori,
copiandoli dall'output di `npx supabase status -o env`:

| Variabile in `.env.local`        | Valore da `supabase status -o env` |
| -------------------------------- | ---------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`       | `API_URL`                          |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`  | `ANON_KEY`                         |
| `SUPABASE_SERVICE_ROLE_KEY`      | `SERVICE_ROLE_KEY`                 |
| `PIN_PEPPER`                     | un segreto casuale, vedi sotto     |

`PIN_PEPPER` è un segreto **solo server** (mai con prefisso `NEXT_PUBLIC_`) che rende le password
Supabase non derivabili dai PIN. Generalo con `openssl rand -hex 32` (oppure
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).

**Attenzione:** se cambi `PIN_PEPPER` tutti i PIN smettono di funzionare. In quel caso l'host deve
risalvare il PIN di ogni invitato da `/host/guests` (**Modifica**), e per l'host rilanciare
`create-host` (o risalvare il suo PIN allo stesso modo da un altro account host).

Per l'accesso opzionale con Face ID / Touch ID (passkey) aggiungi anche, nello stesso file:

```
WEBAUTHN_RP_ID=localhost
WEBAUTHN_ORIGIN=http://localhost:3000
WEBAUTHN_RP_NAME=Festa
```

Poi:

```bash
npm run dev          # http://localhost:3000
npm test             # test unitari
npm run test:int     # test di integrazione (richiede `npx supabase start` già attivo)
npm run db:reset     # riapplica migrazioni e seed al database locale
```

Crea il tuo account host in locale (serve `.env.local` con `NEXT_PUBLIC_SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` e `PIN_PEPPER`):

```bash
npm run create-host -- "Tuo Nome" 1234
```

Poi apri `http://localhost:3000/login` e accedi con nome e PIN.

---

## 2. Deploy di Supabase (piano Free)

1. Vai su https://supabase.com, crea un account e un **nuovo progetto**: piano **Free**, regione **EU**
   (es. Frankfurt o Paris). Scegli e annota la password del database.
2. Dal terminale, nella cartella del progetto:

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>     # <ref> è il codice nell'URL del progetto: https://supabase.com/dashboard/project/<ref>
   npx supabase db push                      # applica le migrazioni 0001–0010
   ```

   Se `db push` si lamenta di `pg_cron`: nel pannello Supabase apri **Database → Extensions**, cerca
   `pg_cron`, attivala, poi rilancia `npx supabase db push`. (Serve per far partire da sole le ondate
   programmate: ogni minuto controlla quelle in scadenza.)
3. Apri **SQL Editor**, incolla il contenuto di `supabase/seed.sql` ed esegui.
4. Prendi le chiavi da **Project Settings → API** (o **Connect**):
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - chiave `anon` / publishable → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - chiave `service_role` / secret → `SUPABASE_SERVICE_ROLE_KEY` (segreta: non condividerla né committarla)
5. **Authentication:** le conferme email **non servono**. Gli account vengono creati dal server
   (nome + PIN, nessuna email reale), quindi non devi configurare provider né SMTP.
   **Authentication → Sign In / Providers → disattiva "Allow new users to sign up"**: gli account li
   crea solo il server, la registrazione pubblica deve restare chiusa.
6. **Authentication → Rate Limits:** alza i limiti di sign-in/sign-up e di verifica token
   (es. 300 ogni 5 minuti). Tutte le richieste di login partono dall'IP del server
   Vercel, quindi i limiti di default si condividono fra tutti gli invitati e possono scattare
   durante l'arrivo ("Troppi tentativi, riprova tra un minuto").
7. **Password policy:** non impostare requisiti di password più forti di 6 caratteri senza regole
   (**Authentication → Sign In / Providers → Email**), altrimenti l'accesso con PIN fallisce.

Il bucket privato `proofs` per le foto viene creato dalle migrazioni.

### Notifiche push (opzionale)

Senza questi passaggi l'app funziona lo stesso: restano la campanella e gli avvisi a comparsa in app.
Le notifiche nascono nel database; la push parte da un trigger (`pg_net`) che chiama
`/api/push/dispatch` su Vercel.

1. Genera le chiavi VAPID: `npx web-push generate-vapid-keys`.
2. Genera il segreto di consegna (almeno 32 caratteri), es. `openssl rand -hex 24`.
3. Su Vercel aggiungi quattro variabili e rifai il deploy:

   | Nome                           | Valore                                                       |
   | ------------------------------ | ------------------------------------------------------------ |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | chiave pubblica generata                                     |
   | `VAPID_PRIVATE_KEY`            | chiave privata generata (segreta)                            |
   | `VAPID_SUBJECT`                | un `mailto:` tuo, es. `mailto:tu@esempio.it`                 |
   | `PUSH_DISPATCH_SECRET`         | il segreto di consegna                                       |

4. Nel **SQL Editor** di Supabase salva due segreti in Vault (stesso valore di `PUSH_DISPATCH_SECRET`):

   ```sql
   select vault.create_secret('https://<nome>.vercel.app', 'app_url');
   select vault.create_secret('<il-segreto-di-consegna>', 'push_dispatch_secret');
   ```

   Se manca uno dei due, il trigger non fa nulla (nessun errore). Per cambiare un valore:
   `select vault.update_secret(id, '<nuovo>') from vault.secrets where name = 'app_url';` (idem per l'altro).
5. Applica la migrazione `0006_notifications.sql`: `npx supabase db push`.
6. In locale puoi provare tutto con `app_url = http://host.docker.internal:3000`; ricorda di
   **rimuovere i segreti Vault locali** prima di lanciare `npm run test:int`, che deve girare senza HTTP.

---

## 3. Deploy su Vercel (piano Hobby)

1. Pubblica il codice su un repository GitHub (privato va bene).
2. Su https://vercel.com crea un account (Hobby, gratuito) → **Add New → Project** → importa il
   repository. In alternativa, da terminale: `npx vercel` (e poi `npx vercel --prod`).
3. In **Environment Variables** inserisci tutte le variabili in un colpo solo. Riepilogo:
   - **4 obbligatorie:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PIN_PEPPER`
   - **3 opzionali per le passkey:** `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN`, `WEBAUTHN_RP_NAME`
   - **4 opzionali per le push:** `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_DISPATCH_SECRET` (vedi la sezione "Notifiche push" sopra)

   Le quattro obbligatorie:

   | Nome                            | Valore                          |
   | ------------------------------- | ------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | Project URL di Supabase         |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chiave anon / publishable       |
   | `SUPABASE_SERVICE_ROLE_KEY`     | chiave service_role             |
   | `PIN_PEPPER`                    | segreto casuale (`openssl rand -hex 32`), solo server |

   Usa lo stesso `PIN_PEPPER` ovunque crei account (Vercel e `create-host`) e non cambiarlo dopo
   aver creato gli invitati: renderebbe inutilizzabili tutti i PIN.

   **Attenzione:** `SUPABASE_SERVICE_ROLE_KEY` non deve MAI avere il prefisso `NEXT_PUBLIC_`:
   finirebbe nel browser di tutti gli invitati e darebbe accesso totale al database.

   Per le passkey (Face ID / impronta) aggiungi anche queste tre, con il dominio di produzione:

   | Nome               | Valore                                                          |
   | ------------------ | --------------------------------------------------------------- |
   | `WEBAUTHN_RP_ID`   | il dominio Vercel senza schema, es. `nome.vercel.app`           |
   | `WEBAUTHN_ORIGIN`  | `https://` + lo stesso dominio, es. `https://nome.vercel.app`   |
   | `WEBAUTHN_RP_NAME` | `Festa`                                                         |

   Se manca una di queste variabili le passkey non funzionano, ma nome + PIN continua a
   funzionare normalmente. Esegui anche la migrazione `0005_passkeys.sql` sul database Supabase.
4. Premi **Deploy**. Al termine l'indirizzo `https://<nome>.vercel.app` deve rispondere. Se cambi le
   variabili in seguito, serve un nuovo deploy (**Deployments → Redeploy**).

---

## 4. Diventare host

1. Lancia dal tuo computer, passando le variabili di **produzione** sulla riga di comando (lo stesso
   `PIN_PEPPER` messo su Vercel; non serve toccare `.env.local`):

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<chiave> PIN_PEPPER=<segreto> npm run create-host:prod -- "Tuo Nome" 1234
   ```

   (`create-host:prod` non legge `.env.local`; `create-host` sì e richiede che il file esista.)

   Il PIN è di 4 cifre. Lo script stampa `Host creato: <nome> (PIN <pin>)`.
2. Apri `https://<nome>.vercel.app/login` e accedi con nome e PIN: gli host vanno direttamente a `/host`.
3. **Non creare ancora gli invitati veri**: prima la prova generale (sezioni 5-7). Per la prova crea
   solo invitati di prova da `/host/guests`.
Da `/home` c'è anche il link **Area host**.

---

## 5. Prima della festa

- **Missioni** (`/host/missions`): modifica o sostituisci le missioni di esempio del seed (individuali
  e di gruppo, punti, eventuale scadenza).
- **Info** (`/host/info`): scrivi le informazioni per gli ospiti e segna come "regole" le sezioni che
  vanno accettate al primo accesso.
- **Ondate** (`/host/waves`): crea le ondate di missioni, con orario programmato oppure da lanciare a
  mano durante la serata.
- **Impostazioni** (`/host/settings`): missioni per invitato (default 3), dimensione squadre (4),
  massimo canzoni (3), approvazione automatica delle prove (default no), classifica visibile (default no).
- **Invitati di prova** (`/host/guests`): per la prova generale crea alcuni invitati di prova (nome +
  PIN di 4 cifre, unici). Gli invitati veri si creano solo dopo il Reset serata (sezione 7).
- **QR** (`/host/qr`): stampa la pagina (i menu si nascondono in stampa). Il QR porta a `/login`.
- **Pausa di Supabase Free:** i progetti Free vengono messi in pausa dopo 7 giorni di inattività.
  **Apri il progetto Supabase (o usa l'app) entro 7 giorni dalla festa**, e controlla che sia attivo il
  giorno prima. Se è in pausa, premi **Restore project** nel pannello.

---

## 6. Checklist prova generale

Fai la prova con **almeno 3 telefoni reali** (iOS e Android), **in rete mobile e non sullo stesso Wi-Fi**,
sull'indirizzo di produzione.

- [ ] Accesso da QR stampato (scansione dal telefono) con nome + PIN creati dall'host
- [ ] "Aggiungi a Home" su iOS e Android: icona corretta, si apre a schermo intero
- [ ] Rientro da `/login` (nome + PIN) su un altro telefono
- [ ] Regole lette e canzoni proposte
- [ ] L'host vede tutto (invitati, check-in, regole, canzoni nel riepilogo e nelle pagine host)
- [ ] Avvio missioni: i telefoni passano alla fase 2 **senza ricaricare la pagina**
- [ ] Aggiornamenti live sul telefono vero: cambio di fase e comparsa di una nuova ondata arrivano
      da soli, senza ricaricare
- [ ] Invio foto di una missione individuale
- [ ] Invio foto di una missione di gruppo
- [ ] Missione a tempo che scade (l'invio dopo la scadenza viene rifiutato)
- [ ] Ondata lanciata a mano ("Lancia ora")
- [ ] Ondata programmata che parte da sola all'orario (pg_cron attivo)
- [ ] Approvazione e rifiuto di una prova dalla coda `/host/review`
- [ ] Accesso tardivo (un invitato creato e che entra per la prima volta dopo l'avvio delle missioni riceve le sue missioni)
- [ ] 5 PIN sbagliati bloccano il nome per qualche minuto
- [ ] Classifica nascosta agli invitati, poi svelata dall'host
- [ ] Chiusura serata: gli invii di prove vengono bloccati
- [ ] Notifiche Android/Chrome: "Attiva notifiche", chiudi Chrome, lancia un'ondata dall'host: la
      notifica arriva; toccandola si apre `/home`
- [ ] Notifiche iPhone in Safari: compare la guida; aggiungi alla Home, apri dall'icona, rientra (PIN
      o Face ID), attiva le notifiche, blocca il telefono, lancia un'ondata: la notifica arriva sulla
      schermata di blocco
- [ ] App aperta: arriva l'avviso a comparsa con il suono e la campanella si aggiorna
- [ ] Missione da 6 minuti: dopo circa 1 minuto arriva "Mancano 5 minuti!", una volta sola
- [ ] Passkey in locale su Mac con Touch ID (Safari o Chrome su `http://localhost:3000`): da `/home`
      premi "Attiva", cancella i cookie, entra da `/login` con "Accedi con Face ID / impronta"
- [ ] Passkey su iPhone (Face ID, Safari) e Android (impronta, Chrome) in produzione: attiva da
      `/home`, chiudi il browser, cancella i dati del sito, accedi con la passkey
- [ ] Apri il link del QR da un'app lettore QR con browser interno: se le passkey non sono supportate
      il bottone non compare e nome + PIN funziona

---

## 7. Dopo la prova: reset e creazione degli invitati veri

**Attenzione:** se hai già creato gli invitati veri, non usare Reset: elimina solo gli invitati di
prova da **Invitati**.

Premi **Reset serata** (Impostazioni → Zona pericolosa), scrivi `RESET` e conferma con **Azzera tutto**.
Se vuoi tenerne traccia, prima salva la serata da **Serate**.

Il reset cancella invitati (e i loro PIN), canzoni, foto, squadre, punti e notifiche, e riporta la
serata alla fase di arrivo con la classifica nascosta e le ondate in bozza. **Restano** missioni
individuali e di gruppo, sezioni Info, regole, impostazioni numeriche, serate salvate e il tuo account
host. Le missioni "specifiche" per un invitato vengono eliminate con l'invitato. Le ondate tornano in
bozza: da `/host/waves` ri-programma l'orario di quelle che vuoi far partire da sole; le scadenze fisse
delle missioni (se le usi) si controllano in `/host/missions`.

Verifica: `/host` mostra 0 invitati (l'host non è contato), le missioni sono ancora in `/host/missions`.

**Solo adesso** crea gli invitati veri da `/host/guests` (nome + PIN di 4 cifre, unici) e comunica a
ciascuno il suo PIN. Gli invitati non si registrano da soli.

Se il reset fallisce a metà (messaggio d'errore) e restano foto: **Storage → proofs** nel pannello
Supabase, seleziona tutto e **Delete**; poi ripremi **Reset serata**.

---

## 8. Durante la serata (flusso host)

1. Gli invitati arrivano, aprono `/login` dal QR, entrano con nome e PIN, leggono le regole e propongono canzoni.
   Controlla in `/host/guests` chi è arrivato (check-in) e in `/host/songs` le canzoni.
2. **Avvia le missioni:** `/host/settings` → **Avvia le missioni**. Si assegnano missioni e squadre
   a tutti gli invitati con check-in; i telefoni passano alla fase missioni da soli.
3. **Revisiona le prove** in `/host/review` (approva o rifiuta). Con l'approvazione automatica
   attiva nelle impostazioni la coda si svuota da sola.
4. **Lancia le ondate** in `/host/waves` (**Lancia ora**) oppure lascia che partano all'orario scelto.
5. **Svela la classifica** da `/host/leaderboard` quando vuoi il momento della verità.
6. **Chiudi la serata:** `/host/settings` → **Chiudi la serata**. Gli invii di prove si bloccano.
7. **Dopo la festa:** salva la serata da **Serate** → **Salva serata** prima di fare il reset: l'archivio
   conserva per ogni invitato arrivo, punti, missioni completate e posizione.

Suggerimenti:

- Se un invitato entra per la prima volta mentre **Avvia le missioni** è in corso e non vede missioni, premi di nuovo
  **Avvia le missioni**: l'operazione è idempotente e assegna solo ciò che manca.
- Se un invitato dimentica il PIN o il nome è bloccato, cambia il PIN da `/host/guests` (**Modifica**);
  cambiare PIN o nome azzera subito il blocco, così l'invitato può riprovare subito (altrimenti scade da solo in pochi minuti).
- Eliminare un invitato cancella anche le sue prove, comprese quelle di gruppo: la squadra può perdere quei punti.

---

## 9. Controlli al primo deploy

1. Un login con nome + PIN sul dominio vero (`https://<nome>.vercel.app`).
2. Nel SQL Editor: `select * from cron.job;` deve mostrare entrambi i job (ondate e promemoria).
3. Con il Vault configurato per le push: `select * from net._http_response order by created desc limit 5;`
   deve mostrare risposte `200`.

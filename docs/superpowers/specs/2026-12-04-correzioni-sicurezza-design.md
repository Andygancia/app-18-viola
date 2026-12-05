# Correzioni di sicurezza (dalla revisione del 2026-12-04)

Data: 2026-12-04

## Intento

La revisione di sicurezza in sola lettura ha trovato 1 problema alto, 1 medio e 4 bassi.
L'utente (host, non sviluppatore) ha approvato di correggerli tutti, prima della festa,
senza cambiare il modo in cui gli invitati usano l'app.

Perché: oggi un estraneo può indovinare il PIN dell'host in pochi giorni, un invitato
smanettone può prendersi punti senza prove saltando l'app, e alcune protezioni standard mancano.

Successo: le sei correzioni sotto sono attive, gli invitati entrano ancora col loro PIN di 4 cifre
dal tastierino numerico, e niente di quello che funziona oggi si rompe.

## Non-obiettivi / anti-obiettivi

- Non riscrivere le azioni degli invitati per farle passare dal server (approccio B scartato).
- Non cambiare l'esperienza degli invitati: stesso login nome + PIN di 4 cifre, stesso tastierino.
- Anti-obiettivo: chiudere fuori l'host vero per più di pochi minuti (con il nuovo codice o con i blocchi).
- Anti-obiettivo: bloccare gli invitati veri per errori normali di digitazione (5 tentativi restano liberi).
- Niente pubblicazione: migrazione su produzione e push si fanno solo dopo, con OK esplicito dell'utente,
  secondo la procedura solita (migrazione prima, poi codice).

## Approcci considerati

- **A) Regole dentro il database (scelto dall'utente).** Controlli in funzioni/regole Supabase
  (una nuova migrazione `0042`), più piccole modifiche all'app. Vale anche per chi salta l'app.
- **B) Tutto passa dal server.** Togliere agli invitati ogni scrittura diretta e passare tutto dal
  service role. Scartato: riscrive quasi tutte le azioni degli invitati, rischio alto a ridosso della festa,
  e il tempo reale resta comunque legato al database.

## Decisioni (prese con l'utente)

1. Codice host: **8 cifre, solo numeri** (tastierino numerico per tutti). Invitati: PIN di 4 cifre.
2. Blocco crescente per gli invitati: 5 minuti → 1 ora → bloccato finché l'host non sblocca.
3. Correzioni 2–6 come proposte nel report (dettagli sotto, scelte mie dove indicato).

## Design

### 1. Login: codice host lungo, blocchi crescenti, nomi di accesso nascosti

**Codice host (8 cifre).**
- Il campo PIN del login (`src/app/login/login-form.tsx`) accetta 4 **oppure** 8 cifre
  (`pattern="\d{4}|\d{8}"`, `maxLength={8}`, resta `inputMode="numeric"`).
  `loginWithNameCore` rifiuta subito (stesso errore "credenziali non valide", tentativo comunque contato)
  un codice di lunghezza diversa da 4 o 8. Il codice di 8 cifre passa per lo stesso `pinToPassword`.
- Il codice host **non viene salvato in chiaro da nessuna parte**: vive solo come password
  (hash) in Supabase Auth, come oggi derivata con `PIN_PEPPER`. La riga dell'host in `guest_pins`
  viene cancellata quando l'host imposta il nuovo codice.
- Nuova colonna `profiles.host_code_set_at timestamptz null`: valorizzata quando un host ha un codice di 8 cifre.
- **"Cambia codice"** nelle Impostazioni host (`/host/settings`): campi "Codice attuale" e "Nuovo codice (8 cifre)"
  + conferma. Il server verifica il codice attuale facendo un accesso di prova (signIn con un client
  usa-e-getta, senza toccare i cookie), poi `admin.auth.admin.updateUserById(password)`,
  cancella la riga in `guest_pins` dell'host, imposta `host_code_set_at = now()`.
  Rifiuta un nuovo codice che non sia esattamente 8 cifre.
- **Avviso** nel layout host, **in ogni pagina host e non chiudibile**, finché
  `host_code_set_at` è null: "Il tuo codice è ancora di 4 cifre: cambialo in Impostazioni" (link).
  Nella procedura di pubblicazione: primo passo dopo il deploy = l'host cambia il codice.
  Il vecchio PIN di 4 cifre continua a funzionare finché l'host non lo cambia (così Andyhost non resta fuori).
- `scripts/create-host.mjs`: richiede 8 cifre, non scrive in `guest_pins`, imposta `host_code_set_at`.
- La pagina Invitati host mostra "—" come PIN per gli host senza riga in `guest_pins`; il PIN degli host
  non si modifica da lì (oggi i controlli PIN sono già nascosti per gli host: verificare e mantenere).
  `updateGuestCore` rifiuta di cambiare il PIN di un host (solo "Cambia codice").

**Blocchi crescenti.** Estendere `login_attempts` e `register_login_attempt` (stessa firma, stesso ritorno
`failures, locked_until`):
- nuova colonna `lock_level int not null default 0` (quanti blocchi ha già preso il nome).
- In ogni giro: tentativi 1–5 verificati; al 6° si blocca. Durata per livello:
  livello 0 → 5 minuti, livello 1 → 1 ora, livello 2+ → **fino a sblocco** (`locked_until = 'infinity'`).
  Allo scadere di un blocco a tempo il contatore riparte da 1 e `lock_level` sale di 1.
- **Host** (il nome appartiene a un profilo `is_host`): blocco sempre di **5 minuti**, il livello non sale mai
  (deciso con l'utente: con 8 cifre indovinare è irrilevante, e così un estraneo non può tenere fuori l'host a lungo).
- **Passkey:** un accesso riuscito con passkey cancella la riga `login_attempts` del `login_name` di quel profilo
  (host e invitati). Il login passkey resta possibile anche da bloccati (come oggi).
- **Emergenza host:** nuovo script `scripts/unlock-login.mjs "<nome>"` (service role, come `create-host.mjs`)
  che cancella la riga `login_attempts` del nome; documentato nel README.
- **Rischio accettato (deciso con l'utente):** chi conosce il nome di un invitato può farlo bloccare fino a sblocco
  sbagliando apposta ~15 volte in ~1h10; l'host lo sblocca con un tocco. Niente blocco per IP (alla festa tutti
  i telefoni condividono lo stesso Wi-Fi).
- Nomi inesistenti: stesso trattamento (nessuna differenza visibile).
- Login riuscito: la riga si cancella (come oggi), quindi anche `lock_level` torna a 0.
- Reset serata: cancella già `login_attempts` (invariato).
- Messaggio all'invitato bloccato in modo permanente: "Troppi tentativi. Chiedi all'host di sbloccarti."
  (nuovo codice errore `blocked` in `LoginError` / `AUTH_MESSAGES`); blocco a tempo: messaggio attuale.
- Il login con passkey non è toccato dai blocchi (come oggi).

**Sblocco da parte dell'host.**
- Nella scheda invitato (`/host/guests/[id]`) e nella lista Invitati: etichetta "Bloccato" quando esiste
  una riga `login_attempts` per il suo `login_name` con blocco in corso (a tempo o permanente).
- Pulsante **"Sblocca accesso"** nella scheda invitato: azione host (`requireHostForAction`) che cancella la riga
  `login_attempts` di quel `login_name` con il service role.

**Nomi di accesso nascosti agli invitati.**
- `revoke select (login_name) on public.profiles from authenticated`.
- Chi lo legge oggi con il client di sessione: `src/app/host/guests/page.tsx` → passare all'admin client
  dopo `requireHost()`. `detail.ts`, `login.ts`, `manage.ts` usano già l'admin. Il builder deve cercare
  ogni altra lettura di `login_name` o `select("*")` su profiles con client di sessione.

### 2. Prove: il database pretende quello che pretende l'app

Nuovo trigger `BEFORE INSERT` su `submissions` (funzione `private.check_submission_proof()`, security definer,
`search_path` fisso), che salta i casi di sistema:
- salta se `current_setting('vv.vote_start', true) = 'on'` (prove create da `start_vote`);
- salta se la richiesta non viene da un utente (`auth.uid()` null, cioè service role / cron / migrazioni);
- salta se il chiamante è host (gli host non inviano prove, ma non vanno bloccati per errore).
Verificato nel codice: gli unici inserimenti di prove da parte degli invitati sono `createSubmissionCore`
(`src/lib/missions/submit.ts`) e `start_vote` (migrazione 0038). Duelli, squadre, persona/squadra random
passano tutti da `createSubmissionCore` con la stessa forma (foto / testo / niente), quindi il trigger li copre
senza eccezioni; bonus, malus, navetta e "late joiner" non scrivono in `submissions`.

Per gli inserimenti degli invitati, leggendo la missione dall'assegnazione:
- missione **non attiva** → errore `inactive`;
- `requires_text` → `photo_path` deve essere null e `note` (ripulita) lunga 1–500;
- altrimenti `requires_photo` → `photo_path` deve essere esattamente `<submitted_by>/<id>.jpg`
  **e** il file deve esistere in `storage.objects` (bucket `proofs`, stesso nome);
- altrimenti → `photo_path` deve essere null;
- in ogni caso azzera `mission_title` e `author_label` (li scrive solo il sistema).
Errore generico per i casi di prova non valida (es. `invalid_proof`), mappato in `submit.ts` su "unknown"
(l'app li blocca già prima, quindi un invitato normale non lo vede mai).
L'ordine con i trigger esistenti (`set_submission_status`, `guard_duel_submission`) va verificato:
il controllo deve valere prima che la prova sia salvata, qualunque sia l'ordine.

### 3. Malus: limite per chi segnala

In `report_malus`: se il chiamante ha già fatto **3 segnalazioni negli ultimi 10 minuti**
(stati diversi da annullato inclusi o no: contano tutte), errore `too_many`.
Messaggio: "Hai fatto troppe segnalazioni: riprova tra qualche minuto." (scelta mia: 3 ogni 10 minuti).
Serializzare con un lock per segnalante per evitare che invii in parallelo superino il limite.

### 4. Notifiche push: solo servizi veri

`savePushSubscription` accetta solo endpoint `https://` il cui host è, o termina con, uno di:
`fcm.googleapis.com`, `android.googleapis.com`, `push.services.mozilla.com`, `web.push.apple.com`,
`notify.windows.com`. Stessa verifica in `dispatchNotification` prima di inviare: le iscrizioni non valide
già salvate vengono saltate (e cancellate). Elenco in un solo modulo condiviso, con test.

### 5. Header di sicurezza

In `next.config.ts` (`headers()`, per tutte le pagine):
- `X-Frame-Options: DENY` e `Content-Security-Policy: frame-ancestors 'none'` (solo questa direttiva:
  una CSP completa rischierebbe di rompere script inline e Supabase);
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- `Permissions-Policy: geolocation=(), microphone=()` (la fotocamera non va bloccata: le prove la usano).
Verificare con `npm run dev` che login, foto, push e service worker funzionino ancora.

### 6. Account disattivati: niente scritture dal database

Helper `private.is_active_user()` (security definer, true se il profilo di `auth.uid()` esiste e `disabled_at` è null),
`execute` per `authenticated`. Aggiunto a:
- regole: `submissions_guest_insert`, `song_requests_own_insert`, `song_requests_own_delete`,
  `profiles_update_own`, regole storage di inserimento/modifica/cancellazione su `proofs` e `avatars` (proprie);
- funzioni: `contest_malus`, `start_vote`, `cast_vote` (`report_malus` lo controlla già).
Le letture non cambiano (rischio basso, il token scade comunque entro 1 ora).

## Vincoli

- Nuove migrazioni `supabase/migrations/0042`–`0046` (una per parte: blocchi di accesso, nomi di accesso
  nascosti, controllo prove, limite malus, account attivi), che ridefiniscono le funzioni
  toccate partendo dalla loro **ultima** versione (attenzione: `start_vote` e `cast_vote` vengono da 0038,
  `report_malus` da 0028, `contest_malus` da 0030, `register_login_attempt` da 0007).
  Le regole si ricreano con `drop policy if exists` + `create policy`.
- Test: unit (vitest) per la logica TS; integration contro il Supabase **locale** per migrazione e regole
  (i test integration svuotano il DB locale: ricreare l'host locale dopo, come da abitudine del progetto).
- Mai `next start` (carica la produzione); solo `npm run dev`.
- Nessuna pubblicazione dentro questo lavoro.

## Pubblicazione (più avanti, solo con l'OK dell'utente)

1. Prima del `db push`, un controllo in sola lettura sul database di produzione: tutti gli indirizzi
   dei servizi push devono essere nella lista consentita. Query:
   `select split_part(endpoint,'/',3) as host, count(*) from push_subscriptions group by 1;`.
   La lista è: fcm.googleapis.com, android.googleapis.com, *.push.services.mozilla.com,
   web.push.apple.com, *.notify.windows.com. Un indirizzo fuori lista smetterebbe di ricevere le
   notifiche senza avvisare, già alla prima notifica.
2. `supabase db push` delle migrazioni 0042–0046 (prima il database).
3. Subito dopo il `db push`, senza pause, il codice (push su main → Vercel). Finché Vercel non ha
   pubblicato, la vecchia pagina Invitati non riesce a leggere i nomi di accesso (la migrazione 0043
   toglie quel permesso) e il vecchio codice mostra un errore generico per il nuovo limite sui malus.
4. Subito dopo il deploy: l'host entra col vecchio PIN a 4 cifre (vale ancora) e cambia il codice
   in Impostazioni con uno di 8 cifre; il banner lo ricorda.
5. Dopo un cambio di codice l'host viene disconnesso da tutti i dispositivi e rientra col codice nuovo.
6. Subito dopo il deploy, inviare una vera prova con foto come invitato di prova. La migrazione 0044 è
   la prima funzione che legge `storage.objects`: in locale funziona, ma in produzione non è ancora
   confermato, e se fallisse ogni prova con foto verrebbe rifiutata.
7. Controllare dal telefono che notifiche push e service worker funzionino ancora (header nuovi).

Attenzione: dopo la 0043 non rimettere mai indietro solo il codice (il "rollback istantaneo" di
Vercel), perché la vecchia pagina Invitati resterebbe rotta. Si torna indietro solo insieme a una
migrazione che ridà quel permesso.

## Lasciato al builder

- Nomi esatti di funzioni/file/test, struttura dei componenti UI, testo esatto di etichette secondarie.
- Come mostrare l'avviso "cambia codice" (banner nel layout host o card in Dashboard).
- Ordine dei trigger su `submissions` (anche via nome, i trigger BEFORE scattano in ordine alfabetico).

## Scelte mie da controllare

- Limite malus 3 segnalazioni ogni 10 minuti.
- Il vecchio PIN dell'host resta valido finché non lo cambia, con avviso visibile.
- CSP limitata a `frame-ancestors`, niente CSP completa.

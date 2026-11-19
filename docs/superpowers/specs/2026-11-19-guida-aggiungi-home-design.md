# Guida "Aggiungi alla Home" (iPhone e Android) — design

Data: 2026-11-19 · App: compleanno-app (VV18)

## Perché

Gli invitati scansionano il QR d'ingresso e l'app si apre nel browser (`/login`). Su iPhone le notifiche
(allarmi missione, bonus, malus) arrivano solo se l'app è aperta dall'icona sulla schermata Home; anche
su Android l'icona dà l'esperienza a tutto schermo. L'utente vuole che **tutti siano obbligati** ad
aggiungerla alla Home, con **un'uscita per i casi estremi**, e che l'autista (account Accesso) **non** sia
obbligato.

## Obiettivi

- Su telefono, quando l'app è aperta **nel browser** (non dall'icona), prima di qualsiasi pagina compare una
  guida a tutto schermo per aggiungerla alla Home, diversa per iPhone e Android.
- Mai mostrata quando l'app è già aperta dall'icona (modalità standalone), né su computer/tablet non iPad.
- Uscita d'emergenza "Non riesco ad aggiungerla" con conferma; ricordata su quel browser.
- L'autista non è obbligato: link "Sei dello staff?" prima del login; dopo il login come Accesso la guida
  non compare più su quel telefono.

## Non obiettivi

- Nessun controllo server sull'installazione (non è verificabile in modo affidabile).
- Nessun cambio al tutorial di primo accesso (resta dopo il login, una volta sola, salvato sul server).

## Anti-obiettivi

- Bloccare un invitato davanti alla porta senza via d'uscita.
- Mostrare la guida a chi ha già l'app sulla Home, al computer dell'host o al proiettore.
- Un'uscita così comoda che nessuno installa: l'uscita è piccola, in fondo, con avviso.

## Approcci considerati

- **A. Blocco a tutto schermo su tutta l'app, solo su telefono nel browser (SCELTO).** Montato nel layout
  radice, appare prima del login e su qualsiasi indirizzo.
- **B. Solo sulla pagina di login.** Più semplice ma aggirabile (link diretti, chi ha già fatto login). Scartato.

## Chi la vede (regole)

La guida compare se **tutte** valgono:
1. telefono: iPhone/iPod, iPad (anche iPadOS che si presenta come Mac con touch — riusare `isIOS` di
   `src/lib/push/support.ts`) oppure Android;
2. non standalone: `matchMedia("(display-mode: standalone)")` falso e `navigator.standalone !== true`;
3. il percorso non è `/accesso` o `/accesso/...` (solo gli account Accesso ci arrivano: gli altri vengono
   rediretti), né `/host` o `/host/...` (solo gli host: console e proiettore, anche se aperti da iPad o
   telefono), né `/offline`; *(Chiamata mia per `/host`: l'host non deve mai trovarsi bloccato durante la festa.)*
4. nessuna esenzione salvata su questo browser (`localStorage`, try/catch):
   - `vv18-install-skip` = uscita d'emergenza confermata;
   - `vv18-install-exempt` = questo telefono è dello staff (scritta quando una pagina `/accesso` o `/host`
     si apre, così anche l'host che guarda le pagine invitato dal telefono non viene bloccato);
5. non è attivo il permesso temporaneo "staff" (vedi sotto).

Se `localStorage` non è disponibile la guida compare comunque e l'uscita vale solo per la sessione corrente
(memoria in pagina) — meglio una guida di troppo che nessuna. *(Chiamata mia.)*

## "Sei dello staff?"

Link discreto in fondo alla guida. Imposta un permesso temporaneo in `sessionStorage`
(`vv18-install-staff`) valido **solo sulla pagina `/login`**: la guida si nasconde lì, l'autista fa login.
- Account Accesso → finisce su `/accesso` (escluso dalla regola 3) e quella pagina scrive
  `vv18-install-exempt`: da allora la guida non compare più su quel browser, nemmeno se torna su `/login`.
- Chiunque altro → appena lascia `/login` il permesso temporaneo non vale più e la guida ricompare.
  *(Chiamata mia: così un invitato non può usare il link per saltare la guida.)*

## Uscita d'emergenza

Link piccolo "Non riesco ad aggiungerla" sotto i passi. Apre una conferma:
"Senza l'icona sulla Home non riceverai gli avvisi delle missioni. Vuoi continuare dal sito?"
Pulsanti: "Continua dal sito" (scrive `vv18-install-skip`, chiude la guida) e "Riprovo" (torna alla guida).

## Contenuto della guida

Stile VV18 (stesso aspetto del tutorial: tutto schermo, logo, figure disegnate in JSX, `motion-safe:`).
Titolo: "Aggiungi VV18 alla Home" · sottotitolo: "Così ricevi gli avvisi delle missioni e la apri con un tocco."

- **iPhone, Safari:** 3 passi con figura: 1) tocca Condividi (quadrato con la freccia, in basso);
  2) scorri e scegli «Aggiungi alla schermata Home», poi «Aggiungi»; 3) apri VV18 dall'icona sulla Home.
  Nota: "Dall'icona entri con il tuo nome e PIN."
- **iPhone, Chrome:** stessi passi ma Condividi è in alto a destra nella barra dell'indirizzo.
- **iPhone, altro browser o app** (es. Instagram, Facebook, Messenger, Line, Telegram in-app, Firefox,
  Edge…): un passo solo "Apri questa pagina in Safari" con pulsante "Copia link" (copia l'indirizzo
  corrente) e istruzione per incollarlo in Safari. *(Chiamata mia: lì non si può aggiungere alla Home.)*
- **Android, Chrome (o browser che offre l'installazione):** pulsante grande "Installa VV18" che usa
  l'evento `beforeinstallprompt` (catturato appena la pagina si carica, prima che la guida compaia). Dopo
  l'installazione (`appinstalled` o scelta "accepted"): messaggio "Fatto! Apri VV18 dall'icona sulla Home".
  Se l'evento non arriva (browser senza supporto, o app già installata): passi a mano — menu ⋮ in alto a
  destra → «Aggiungi a schermata Home» / «Installa app» → apri dall'icona; più la riga "Se l'hai già
  installata, aprila dall'icona sulla Home."
- **Android, altro browser** (Samsung Internet, Firefox): stessi passi a mano, con "menu" generico.

Su iPhone e Android, sotto i passi: "Se l'hai già aggiunta, chiudi questa pagina e apri VV18 dall'icona
sulla Home." (Un link condiviso aperto nel browser mostra la guida anche a chi ha già l'icona; le notifiche
invece aprono l'app installata.) *(Chiamata mia.)*

In fondo, in piccolo: "Sei dello staff?" e "Non riesco ad aggiungerla".

L'esenzione e l'uscita non scadono e non vengono contate sul server; "Reset serata" non le tocca (sono nel
telefono). *(Chiamata mia: i telefoni della prova sono quasi sempre di staff.)*

## Dove si aggancia

- `src/app/layout.tsx`: nuovo componente client `InstallGate` dopo `{children}`, sopra tutto (overlay
  fisso, `z` sopra il tutorial e gli overlay esistenti, blocca lo scroll del body mentre è aperto).
  Nessun contenuto prima del montaggio (decide nel browser), quindi niente differenze di idratazione.
- `src/app/accesso/page.tsx`, `src/app/accesso/presenti/page.tsx` e `src/app/host/layout.tsx`: piccolo
  componente client che scrive `vv18-install-exempt` al montaggio.
- Logica pura (regole sopra, riconoscimento browser) in `src/lib/install/` con test unitari.
- Il manifest (`public/manifest.webmanifest`, `start_url: /home`) e il service worker esistono già: su
  Android Chrome l'app è già installabile.

## Prove

- Unit test della logica: combinazioni di user agent (iPhone Safari, iPhone Chrome `CriOS`, iPhone
  Instagram/FBAN, iPadOS-Mac con touch, Android Chrome, Samsung Internet, desktop), standalone, percorsi
  `/accesso`, esenzioni, permesso staff solo su `/login`.
- Browser (pannello integrato, `npm run dev`, emulazione mobile): guida visibile su `/login` con UA iPhone
  e Android, nascosta su desktop e su `/accesso`; uscita d'emergenza ricordata dopo ricarica; staff link
  nasconde solo `/login`; con `display-mode: standalone` simulato la guida non compare.
- Da verificare alla prova su telefoni veri: Safari iPhone, Chrome Android (pulsante Installa), app
  aperta dall'icona senza guida.

## Lasciato al costruttore

- Disegno delle figure, testi minori, animazioni (rispettando Animazioni ridotte).
- Struttura dei componenti.

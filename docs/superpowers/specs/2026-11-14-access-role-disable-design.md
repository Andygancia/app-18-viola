# Utente "Accesso" e disabilitazione degli account

Primo pezzo del lavoro VV18. Il riferimento grafico è `VV18-specifica-layout.pdf`. I pezzi successivi sono: base grafica, Home e allarme, Missioni, Classifica e fine serata, rifiniture.

## Perché

- **Utente "Accesso":** l'autista della navetta deve poter mostrare il QR di ingresso agli invitati dal proprio telefono, senza accedere alla dashboard.
- **Disabilitazione:** quando gli invitati sono arrivati, l'host vuole togliere l'accesso all'autista senza cancellarne l'account. La stessa funzione serve per qualsiasi utente.

## Decisioni prese con l'host

### Utente "Accesso"

- **Creazione:** l'host lo crea dalla pagina Invitati scegliendo il tipo **Invitato** o **Accesso**. Il login resta nome + PIN a 4 cifre.
- **Cosa vede dopo il login:**
  - solo una schermata nera VV18 con il QR grande verso la pagina di login e la scritta "Scansiona per entrare";
  - dove il browser lo supporta, la pagina tiene lo schermo acceso (Wake Lock).
- **Esclusioni:** è fuori da missioni, squadre, classifica, presenze, canzoni, archivio serate, "Chi riceve cosa", notifiche di gioco e schermata del soprannome.
- **In dashboard:** compare in Invitati in una sezione separata, "Accessi".

### Disabilitazione

- **Chi:** qualsiasi utente tranne l'host.
- **Comandi:** in Invitati ci sono i tasti **Disabilita / Riabilita** e l'etichetta "Disabilitato".
- **Cosa resta salvato:** profilo, punti, foto, missioni e posizione in classifica.
- **Effetto sull'utente:**
  - non può accedere: il login mostra "Accesso disabilitato. Chiedi all'organizzatore.";
  - se è già dentro, viene disconnesso alla prima richiesta e mandato al login con lo stesso messaggio.
- **Riabilitazione:** l'utente rientra con lo stesso nome e PIN e ritrova tutto com'era.

## Proposte dell'assistente

- **Blocco su due livelli:** si ban-a l'utente in Supabase Auth e in più l'app controlla `disabled_at` su ogni richiesta, nel proxy. Il ban da solo non basta, perché la sessione già aperta resta valida fino alla scadenza del token.
- **Reset serata:** cancella anche gli utenti Accesso, come tutti gli altri non-host.
- **Presenze:** un utente Accesso non può essere segnato come arrivato.
- **Login:** il messaggio "disabilitato" compare se il nome corrisponde a un account disabilitato, anche prima della verifica del PIN, perché il ban impedisce di verificarlo. Il costo è che chi conosce un nome può scoprire che quell'account è disabilitato.

## Dati

- **Tipo di utente:** `profiles.role text not null default 'guest' check (role in ('guest','access'))`.
- **Disabilitazione:** `profiles.disabled_at timestamptz null`.
- **Lettura:** gli utenti autenticati possono leggere solo queste due colonne del proprio profilo, secondo il modello per colonne della migrazione 0010. Non possono modificarle.

## Approcci considerati

1. **Account Accesso come host con permessi ridotti:** mescolerebbe ruoli diversi nell'area protetta. Scartato.
2. **Disabilitazione solo con il ban:** l'utente resterebbe dentro fino a un'ora. Scartato.
3. **Colonna `role` più `disabled_at`, ban e controllo nel proxy (scelto).**

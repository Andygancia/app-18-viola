# Host dashboard VV18 — passo 1 (menu laterale, tema scuro, nuova dashboard)

## Perché
L'host guida la serata da un **portatile**. Oggi l'area host è chiara, con 14 pillole in alto e un "Riepilogo" di 6 numeri. Vuole lo stile VV18 degli invitati, un menu a sinistra con le sezioni e una schermata principale che faccia capire a colpo d'occhio come va la serata e cosa richiede un intervento.

## Obiettivi
- Menu laterale fisso a **sinistra** su schermo largo (≥ `lg`, 1024px) con icona + etichetta per ogni sezione, voce attiva evidenziata, badge Revisione, Esci in fondo.
- Sotto `lg` (telefono): barra in alto con logo VV18 e tasto menu (icona hamburger) che apre il menu come pannello sopra la pagina; si chiude con tap fuori, Esc o scelta di una voce.
- Tutta l'area host passa al tema scuro VV18 (sfondo `--vv-bg`, testo `--vv-text`, font Inter/Space Grotesk) a livello di cornice.
- `/host` diventa la **Dashboard** (sostituisce "Riepilogo").

## Non-obiettivi (passo 2, separato)
- Restyle delle 13 pagine interne (tabelle, form, bottoni). In questo passo restano come sono: per non stonare, il contenuto delle pagine interne viene mostrato dentro un pannello chiaro arrotondato (`bg-white text-zinc-900 rounded-2xl`) dentro la cornice scura. Il passo 2 lo toglie pagina per pagina.
- Il proiettore (`/host/leaderboard?proiettore=1`) e la stampa QR non cambiano: con `proiettore=1` o in stampa il menu non si mostra (stampa: `print:hidden` come oggi).

## Anti-obiettivi
- Niente animazioni pesanti, niente emoji. Solo transizioni brevi di colore/opacità (≤150 ms) e icone a linea sottile (stile `src/components/vv/icons.tsx`).
- Nessuna nuova libreria (grafico in SVG a mano).
- Nessun lavoro in background in produzione (niente cron/tabelle di campioni).
- La dashboard non deve appesantire la serata: un solo poll ogni 10 s, solo con la pagina visibile.

## Approcci considerati
**Grafico del carico**
- **A (scelto):** la dashboard aperta interroga ogni 10 s un endpoint host; il DB espone una funzione `host_db_stats()` (security definer, solo host) con connessioni attive e contatori transazioni; il server misura il tempo di risposta della chiamata. Storico in memoria, ultimi ~10 minuti (60 punti), riparte da zero al reload.
- B: pg_cron salva un campione al minuto in tabella — scartato: un altro processo sempre attivo in produzione per poco beneficio.
- C: API di gestione Vercel/Supabase (CPU, memoria) — scartato: richiede chiavi segrete di gestione nell'app.

**Ampiezza del redesign**
- **A (scelto):** due passi — (1) cornice + tema + dashboard, (2) restyle pagine interne. Ognuno si pubblica da solo.
- B: tutto insieme — scartato: troppo grande da verificare prima della prova generale.

## Menu (ordine e icone)
Dashboard, Fasi, Invitati, Missioni, Piano, Revisione (badge), Assegna punti, Classifica, Foto, Canzoni, Info, QR, Serate, Impostazioni; separatore; Esci (rosso tenue). Gruppi visivi suggeriti: *Serata* (Dashboard, Fasi, Revisione, Assegna punti, Classifica), *Preparazione* (Invitati, Missioni, Piano, Info, QR), *Contenuti* (Foto, Canzoni), *Archivio* (Serate, Impostazioni). Icone nuove aggiunte a `icons.tsx` con lo stesso `makeIcon`. Voce attiva = `usePathname()` uguale o prefisso (Dashboard solo esatto).

## Dashboard: blocchi
Griglia a card `vv-card` (2–3 colonne su portatile, 1 su telefono). Ogni card ha icona + titolo piccolo, valore grande, link "Apri" alla sezione.

1. **Fase della serata** — Arrivo / Missioni / Finita, con i tre passi in riga e quello corrente evidenziato; link a Fasi. (Nessun bottone di cambio fase qui: resta in Fasi, che ha le conferme.)
2. **Presenti** — `presenti / invitati`, barra di avanzamento, regole lette; elenco degli ultimi 5 arrivati (avatar + nome + ora).
3. **Da revisionare** — prove in attesa (stesso filtro di Revisione) e malus contestati, separati; colore `--vv-warn` se > 0, `--vv-ok` se 0; link a Revisione.
4. **Missioni** — righe del Piano lanciate (`released`) / totali escluse le `cancelled`; **prossima missione** = la riga `planned` con l'ora futura più vicina (titolo + ora + tra quanti minuti); le righe `waiting` (scadute ma bloccate) non sono "prossime": se ce ne sono, avviso in `--vv-warn` "N missioni in attesa" con link al Piano; prove arrivate negli ultimi 15 minuti. *(scelte mie)*
5. **Classifica** — top 3 (nome + punti), dalla stessa fonte della pagina Classifica.
6. **Navetta** — modalità (Automatico/Andata/Ritorno/Nessuna), orario ritorno, iscritti andata/ritorno, saliti al ritorno.
7. **Canzoni** — in coda (proposte non suonate) / suonate.
8. **Carico** — due grafici a linea piccoli: *Database* (connessioni attive e query/s) e *Server* (tempo di risposta in ms). Valore attuale grande, stato testuale: "Normale" / "Sotto sforzo" / "Lento". *(scelte mie)* Le connessioni contate sono quelle dei client (`backend_type = 'client backend'`, qualsiasi stato, esclusa la sessione della funzione stessa), che includono pooler/realtime/PostgREST di Supabase: il grafico mostra queste in rapporto a `max_connections`, con le "attive" (`state = 'active'`) come numero secondario. Soglie database: < 50% di `max_connections` normale, < 80% sotto sforzo, oltre al limite. Soglie server: risposta < 800 ms normale, < 2000 ms sotto sforzo, oltre lento. Se la chiamata fallisce: punto vuoto e scritta "Nessuna risposta".

I dati dei blocchi 1–7 vengono caricati lato server al render e aggiornati ogni 30 s con `router.refresh()` solo se la scheda è visibile (componente `AutoRefresh` già esistente se adatto). Il blocco 8 è un componente client separato con il suo poll a 10 s.

## Endpoint carico
- Migration `0036_host_db_stats.sql`: funzione `public.host_db_stats()` returns json `{active, clients, max_connections, xact_commit, xact_rollback, at}` da `pg_stat_activity` (filtrata sul database corrente) e `pg_stat_database`; `security definer`, controlla che `auth.uid()` sia host (come le altre funzioni host), `grant execute` a `authenticated`. Da verificare prima di scrivere la migration: che il proprietario della funzione (`postgres`) veda tutte le sessioni in `pg_stat_activity` (ruolo `pg_read_all_stats`), in locale e in prod (query di sola lettura); se in prod non le vedesse, contare comunque le righe (sempre visibili) e mostrare solo "connessioni" senza "attive".
- Route handler `GET /api/host/load` (solo host, `no-store`): misura il tempo della chiamata rpc, risponde `{dbActive, dbClients, dbMax, xact, at, dbMs}`. Il client calcola query/s come differenza di `xact` tra due campioni / secondi trascorsi, e il tempo di risposta server come durata totale della fetch misurata nel browser.

## Vincoli
- Next.js 16 (App Router, Suspense, `connection()`), Supabase, Tailwind 4 con i token `--vv-*` già in `globals.css`.
- Pubblicazione: migration 0036 su prod **prima**, poi merge + push (procedura abituale).
- `requireHost()` resta la guardia; il badge Revisione rimane fuori dal guard come oggi.

## Lasciato al builder
Dimensioni esatte, spaziature, scelta delle singole icone, forma del grafico (linea + area tenue), testi secondari, come strutturare le query (funzione `loadDashboard` in `src/lib/host/`), test unitari per le soglie di stato e il calcolo query/s.

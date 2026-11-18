# Rivelazione classifica dall'ultimo al primo — design

## Perché
A fine serata la classifica va svelata con suspense: dall'ultimo classificato fino al vincitore.
Prima sul proiettore (l'host detta il ritmo col tasto Invio del Mac), poi sui telefoni degli
invitati quando l'host la rende visibile (in automatico, più lenta sui primi 5).

Oggi: solo il podio entra 3°→2°→1° (0,4 s di stacco); la lista dal 4° in giù appare subito.
Il proiettore (`/host/leaderboard?proiettore=1`) usa lo stesso `Podium` in grande e con 20
invitati la lista esce dallo schermo.

## Obiettivi
- Proiettore: posizioni svelate una alla volta con Invio, dall'ultima alla prima.
- Telefoni: stessa rivelazione in automatico dopo "CLASSIFICA SBLOCCATA", rallentando sui primi 5.

## Non obiettivi
- Nessuna sincronizzazione proiettore ↔ telefoni; nessuna migrazione; nessun suono nuovo.
- La pagina host normale (`LeaderboardView`, chiara) non cambia.

## Anti-obiettivi
- Layout che salta mentre le righe compaiono.
- Un aggiornamento automatico (AutoRefresh) che a metà rivelazione rimescola o rivela tutto.

## Approcci
- **Scelto — un componente con "quante posizioni svelate"**: il podio/lista riceve un contatore;
  sul proiettore avanza con la tastiera, sui telefoni con un timer. Un solo disegno, due "motori".
- Scartato: due componenti separati (duplica podio e lista).
- Scartato: animazione solo CSS con ritardi (non guidabile da tastiera, non si torna indietro).
- Layout proiettore: l'host ha scelto **B** (tutto in una schermata che si riempie) invece di
  "una scheda a tutto schermo alla volta".

## Design deciso
**Proiettore**
- Una schermata Full HD (1920×1080) senza scroll: podio in alto (più basso di oggi), sotto la
  lista 4–N su due colonne (prima metà a sinistra, es. 4–12; resto a destra, es. 13–20).
- All'apertura tutti i posti sono riservati ma vuoti/invisibili (niente salti di layout).
- **Invio** svela la posizione successiva (N → 4, poi 3°, 2°, 1° sul podio); il 1° ha un
  bagliore più forte. **Backspace** torna indietro di una. Invio a fine rivelazione non fa nulla.
- Scritta piccola "Invio ▸ prossimo" in basso, sparisce a rivelazione completa.
- Le righe restano "congelate" ai dati di apertura finché la rivelazione non è completa
  (l'AutoRefresh non le cambia); poi seguono i dati nuovi. Ricaricare la pagina riparte da zero.

**Telefoni**
- Layout attuale (podio + lista sotto). Dopo l'intro "CLASSIFICA SBLOCCATA" (già una volta per
  telefono) le righe compaiono dal basso: ~0,6 s l'una fino al 6°; 5° ~1,2 s, 4° ~1,5 s;
  3° ~2 s, 2° ~2 s, 1° ~2,5 s.
- La pagina scorre per seguire la riga che compare e finisce in alto sul vincitore.
- Un tocco salta alla fine. Già vista sul telefono → tutto visibile subito.
- "Animazioni ridotte" / prefers-reduced-motion → tutto visibile subito.

## Lasciato al costruttore
- Tempi esatti (entro i valori sopra), stile dell'entrata di ogni riga (riuso di
  `vv-podium-rise`/`vv-fade-in`), dimensioni precise per far stare tutto in 1080p.
- Con pochi invitati (<4) la lista è vuota e si svela solo il podio.

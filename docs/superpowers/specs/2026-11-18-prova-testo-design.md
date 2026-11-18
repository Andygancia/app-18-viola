# Prova testuale per le missioni — design

## Perché
Alcune missioni si dimostrano con un'informazione, non con una foto (es. "scopri il secondo nome di X"). L'host deve poter chiedere, per singola missione, una prova scritta.

## Obiettivi
- L'host sceglie per ogni missione: foto, testo, oppure nessuna prova (conferma).
- Con "testo" l'invitato scrive la risposta e non può inviare un testo vuoto.
- L'host vede il testo in Revisione (già supportato: `submissions.note` è mostrato).

## Non-obiettivi
- Testo facoltativo aggiunto alle missioni con foto o "HO FINITO" (opzione B scartata).
- Foto + testo insieme sulla stessa missione.

## Approcci
1. **Seconda spunta `requires_text` accanto a `requires_photo`** — scelto. Retrocompatibile: il codice in produzione continua a leggere `requires_photo` tra `supabase db push` e il deploy Vercel.
2. Campo unico `proof_type` (foto/testo/nessuna) — più pulito ma tocca ogni uso di `requires_photo` e rompe l'app online nella finestra tra migrazione e deploy.

## Design
- **DB (migrazione 0034):** `missions.requires_text boolean not null default false` + check `not (requires_photo and requires_text)`. Il testo va in `submissions.note` (già esistente, max 500 caratteri).
- **Host, form missione:** spunta "Serve un testo" accanto a "Serve la foto"; spuntarne una toglie l'altra. Il server rifiuta comunque entrambe vere (`invalid`).
- **Invio (server):** se la missione richiede testo, `note` deve essere non vuota (dopo trim) e ≤ 500 caratteri e `photoPath` deve essere null; altrimenti errore `unknown`.
- **Invitato, dettaglio missione:** "Prova richiesta: un testo"; casella di testo (max 500, contatore) + bottone **INVIA PROVA**, disattivato finché vuota; poi la stessa animazione di successo delle altre prove. Errori come per "HO FINITO".
- **Allarme missione:** "Prova: testo".
- **Revisione host:** nessuna modifica (mostra già la nota).

## Lasciato a chi implementa
Stile esatto della casella (in linea con `vv-card2` / `ConfirmBox`), test di integrazione su `createSubmissionCore` e `upsertMissionCore`.

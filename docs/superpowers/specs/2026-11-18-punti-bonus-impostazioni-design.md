# Punti bonus nelle Impostazioni ospite — design breve

**Perché:** l'host vuole spiegare agli ospiti come si guadagnano i punti bonus, con un testo che può cambiare dalla dashboard.

**Obiettivi:** voce "Punti bonus" nel foglio Impostazioni ospite → sotto-schermo con il testo dell'host e "‹ Indietro" per tornare al menu; testo modificabile in Host → Info e regole.
**Non obiettivi:** formattazione ricca, più testi, cronologia.

## Approcci
1. **Colonna `event_settings.bonus_points_text` (scelto):** un solo testo fisso, nessun rischio che venga eliminato/riordinato; non toccato da Reset serata.
2. Sezione speciale in `info_sections`: niente migrazione ma comparirebbe anche nelle regole della Home e potrebbe essere cancellata per errore.
3. Testo nel codice: non modificabile dalla dashboard → scartato.

## Design
- Migrazione 0031: `alter table event_settings add column bonus_points_text text not null default ''` (lunghezza ≤ 4000). RLS esistente: lettura per autenticati, update per host.
- Azione server `updateBonusPointsText(text)` (host), revalida `/host/info`.
- Host Info: card "Testo Punti bonus" in cima (textarea + Salva + "Salvato").
- Ospite: `SettingsSheet` vista `"bonus"`; il testo viene letto dal client Supabase del browser all'apertura; `whitespace-pre-line`; vuoto → "Nessuna informazione per ora."; errore → messaggio.

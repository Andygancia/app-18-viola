# Approvazione e destinatari per missione — design breve

Data: 2026-11-17 · Stato: approvato dall'host

## Perché
L'host vuole decidere missione per missione se una prova vale subito o passa dalla Revisione,
e scegliere chi riceve una missione dalla scheda stessa, senza aprire la pagina separata
"Chi riceve cosa".

## Obiettivi
1. Ogni missione individuale, specifica e di gruppo ha una casella "Approva automaticamente".
   Spuntata → la prova è approvata all'invio; non spuntata → resta in attesa in Revisione.
2. La casella globale "Approva automaticamente le prove" sparisce da Impostazioni.
3. Ogni scheda di missione individuale, di gruppo e duello nella pagina Missioni contiene la scelta
   "Chi la riceve" (Tutti / Tutti tranne… / Solo… + caselle degli invitati), salvata con l'unico
   tasto "Salva" della scheda. La pagina `/host/missions/audience` e il link "Chi riceve cosa →" spariscono.

## Non obiettivi
- Nessuna casella di approvazione sui **duelli**: le loro prove restano sempre approvate
  (vince il primo che porta a termine). Nella scheda duello la casella non compare affatto.
- Le missioni **specifiche** non hanno "Chi la riceve": hanno già il loro unico invitato.
- Nessun cambio a "Destinatari" (Normale / Tutti / N a caso): resta un campo separato che dice
  *quante* persone, mentre "Chi la riceve" dice *tra chi*.

## Anti-obiettivi
- Cambiare il comportamento della serata al passaggio: le missioni esistenti devono comportarsi
  come prima.
- Ri-approvare o ri-bocciare prove già inviate quando si cambia la casella.

## Vincoli
- Migrazione `0027`: colonna `missions.auto_approve boolean not null default false`; le righe
  esistenti prendono il valore attuale di `event_settings.auto_approve`.
- Il trigger `set_submission_status()` legge `missions.auto_approve` della missione della prova
  invece del valore globale; i duelli restano sempre `approved`.
- La colonna `event_settings.auto_approve` resta nel database ma non è più usata né mostrata
  (scelta del costruttore: evita di toccare reset/archivio; si può eliminare in seguito).
- Pubblicazione: migrazione applicata in produzione **prima** del push del codice.

## Approcci considerati
- **Scelto — colonna per missione + scheda unica.** Un campo su `missions`, il trigger lo legge;
  la scheda `MissionForm` integra la parte "Chi la riceve" riusando `setMissionAudienceCore`.
- Scartato — tenere il globale come "predefinito" e la casella come eccezione: due posti da capire.
- Scartato — lasciare la pagina "Chi riceve cosa" e aggiungere un link per missione: l'host ha
  chiesto esplicitamente di averlo nella scheda.

## Dettagli decisi
- Missioni nuove: approvazione **manuale** (casella non spuntata).
- Cambiare la casella vale solo per le prove inviate da quel momento; quelle in attesa restano in Revisione.
- Nella scheda di una missione nuova, "Chi la riceve" parte da "Tutti" e si salva insieme alla creazione.

## Lasciato al costruttore
- Come salvare missione + destinatari con un solo tasto (due chiamate in sequenza, o estensione
  di `upsertMission`), purché un errore sia mostrato chiaramente.
- Aggiornamento dei test di integrazione che oggi impostano `event_settings.auto_approve`.

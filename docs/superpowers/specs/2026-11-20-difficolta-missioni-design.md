# Difficoltà delle missioni — design (piccola modifica)

**Intento:** l'host sceglie per ogni missione una difficoltà 1–3 (1 facile, 3 difficile); l'invitato la vede come pallini pieni su 3, per capire subito quanto è impegnativa. Solo grafica: non tocca punti, piano, classifica.

**Approcci considerati:** (a) colonna `missions.difficulty` smallint 1–3 — scelto, semplice e coerente con gli altri flag; (b) derivarla dai punti — scartato, l'host vuole sceglierla a mano; (c) testo libero/etichetta — scartato, i pallini richiedono un numero.

**Decisioni (dell'host):**
- 1–3, default 1 per nuove ed esistenti.
- Visibile all'invitato in lista Missioni, dettaglio missione e scheda attiva in Home.

**Mie scelte:**
- Migrazione 0041: `difficulty smallint not null default 1 check (difficulty between 1 and 3)`. L'aggiunta della colonna non scatta trigger; modificare la difficoltà dopo segna il piano "non aggiornato" come già fa ogni altra modifica di una missione (comportamento esistente, lasciato invariato).
- Dashboard: in `MissionForm` accanto a "Punti", tre pallini cliccabili (input hidden `difficulty`); vale per tutti i tipi, duelli compresi. `manage.ts` valida intero 1–3.
- Invitato: componente `DifficultyDots` (3 pallini ~6px, pieni lilla, vuoti solo bordo), `aria-label="Difficoltà N su 3"`, accanto a `+N PT`.

**Non-obiettivi:** nessun effetto su punteggi, generazione piano, filtri.

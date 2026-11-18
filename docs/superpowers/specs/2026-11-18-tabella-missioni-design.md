# Tabella missioni (host · Missioni) — design breve

**Intento:** in /host/missions le missioni già create sono schede-form tutte aperte, lunghe da scorrere. L'host vuole una lista compatta stile Storico di Assegna punti: una riga per missione, espandibile con la freccetta per modificarla.

**Obiettivi**
- Form "Nuova missione" invariato in alto; schede per tipo (Individuali/Specifiche/Di gruppo/Duelli) invariate.
- Sotto, sezione con elenco righe (`ul divide-y`, come Storico in `PointsAdmin.tsx`).
- Riga chiusa: titolo in grassetto, nome invitato (solo Specifiche), punti, "disattivata" grigio + riga sbiadita se non attiva, chevron a destra.
- Riga aperta: il `MissionForm` esistente, senza titolo ripetuto né bordo esterno; dopo Salva resta aperta e mostra "Salvato".
- Più righe aperte insieme; tutte chiuse al caricamento.

**Non obiettivi:** nessuna funzione nuova (niente Elimina), nessuna migrazione, nessuna modifica ai campi del form.

**Approcci considerati**
1. *Componente client `MissionsTable` con stato espanse + `MissionForm` con prop `embedded`* — scelto: riusa il form, stato aperto sopravvive al remount del form dopo il salvataggio (la key cambia).
2. `<details>/<summary>` nativo — scartato: lo stato aperto si perde al remount quando la key cambia, e lo stile chevron va rifatto comunque.
3. Riscrivere un editor nuovo — scartato: duplica la logica del form.

**Lasciato al builder:** estrarre `Chevron` condiviso (oggi privato in PointsAdmin) o duplicarlo; etichetta vuota "Nessuna missione".

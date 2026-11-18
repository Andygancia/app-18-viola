# Salva solo se modificata — design breve

**Perché:** nella riga aperta di una missione esistente il tasto Salva è sempre visibile anche quando non c'è niente da salvare.

**Cosa cambia (solo missioni esistenti nella tabella)**
- Aprendo una riga, Salva non c'è; c'è solo Elimina.
- Alla prima modifica di un qualsiasi campo (testo, numeri, caselle, menu, "Chi la riceve"), Salva compare (a sinistra di Elimina, come ora).
- Durante il salvataggio resta visibile con "Salvo...". Salvataggio riuscito → Salva sparisce di nuovo e compare "Salvato". Errore (o "chi la riceve" non salvato) → Salva resta, per riprovare.
- Se riporti a mano un campo al valore di prima, Salva resta (scelta mia: basta "hai toccato qualcosa", niente confronto campo per campo).
- Il popup "Nuova missione" non cambia: Salva sempre visibile.

**Non obiettivi:** nessun tasto "Annulla modifiche", nessuna migrazione.

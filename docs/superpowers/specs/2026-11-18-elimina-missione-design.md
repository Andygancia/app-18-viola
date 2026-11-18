# Elimina missione — design breve

**Perché:** l'host vuole poter eliminare le missioni create (oggi può solo disattivarle).

**Regola scelta (A):** si può sempre eliminare, con avviso. Eliminare una missione cancella in cascata assegnazioni, "chi la riceve", duelli; le righe del Piano perdono la missione; le prove restano ma orfane, quindi i punti guadagnati con quella missione spariscono dalla classifica.

**Cosa cambia**
- Nella riga aperta della tabella "Missioni create", accanto a Salva, un tasto rosso **Elimina** (solo missioni esistenti, non nel popup "Nuova missione").
- Elimina apre un popup di conferma (stile Reset serata / popup invitati): titolo "Eliminare la missione?", il titolo della missione, "Ricevuta N volte · X prove inviate."; se X > 0, in rosso: "I punti già guadagnati con questa missione verranno tolti. Per tenerli, disattivala invece di eliminarla."; poi "L'operazione non si può annullare."; tasti Annulla / Elimina (rosso).
- Dopo l'eliminazione il popup si chiude e la riga sparisce. Errore → popup aperto con "Eliminazione non riuscita. Riprova."
- Prima di eliminare, sulle prove della missione si salvano titolo missione e autore (`submissions.mission_title`, `author_label`, come già fa la cancellazione invitato in 0015), così in Foto le foto restano descritte.

**Non obiettivi:** nessuna migrazione; nessun cestino/annulla.

**Approcci:** A (sempre, con avviso — scelto dall'utente) vs B (solo se mai ricevuta — scartato: impedisce di togliere missioni durante la serata).

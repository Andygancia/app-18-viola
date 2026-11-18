# /squadra-random + menu comandi: design breve

## Intento
1. Nuovo comando `/squadra-random` nel nome/descrizione missione: chi riceve la missione vede il nome di una squadra estratta a caso (sfida dal vivo; per la squadra estratta non succede nulla nell'app).
2. Nella dashboard, scrivendo `/` nel titolo o nella descrizione di una missione si apre un menu con tutti i comandi (nome + spiegazione breve), sceglibile con click o frecce+Invio/Tab, Esc chiude — come le skill di Claude.
3. Nei campi della dashboard i comandi riconosciuti appaiono evidenziati in blu.

## Decisioni (approvate)
- Estrazione `/squadra-random` una volta per assegnazione, alla consegna, salvata (`assignments.random_group_id`), come `/persona-random`.
- Candidati: squadre con almeno un membro presente (`private.plan_present`), esclusa la squadra di chi riceve (per missioni a squadra: la squadra destinataria; per invitati singoli/duelli: la squadra di cui fanno parte, se esiste; nei duelli anche la squadra dell'avversario).
- Nessuna squadra disponibile → testo `una squadra a caso`. Squadra eliminata → stesso fallback.
- Nome mostrato: `groups.name`, o `Squadra <id>` se vuoto (come il resto dell'app).
- Più `/squadra-random` nello stesso testo → stessa squadra. Può convivere con `/persona-random` nello stesso testo.
- Notifiche risolte come per la persona (trigger su notifications).
- Menu ed evidenziazione su entrambi i campi, sia nella finestra Nuova missione sia nelle righe esistenti (stesso MissionForm). Elenco comandi in un unico registro TS.
- Lato invitati il nome estratto resta testo normale (niente blu).

## Approcci
- Scelto: estendere il meccanismo di 0032 (nuova colonna + trigger aggiornati in 0033), registro comandi TS condiviso, componente campo con overlay di evidenziazione + popup.
- Scartati: editor rich-text (contenteditable/libreria) — pesante e rischioso su iPhone; evidenziazione solo in anteprima sotto il campo — non è quello chiesto.

## Non-obiettivi
- Nessun comando oltre i due. Nessun ri-sorteggio. Nessun effetto per chi è estratto.

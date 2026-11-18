# Malus: tasto OK e precedenza sulle altre notifiche — design breve

## Perché
Il pop-up MALUS offre solo "Contesta" e sparisce dopo 4 s; se l'app è chiusa quando arriva il malus,
l'invitato non lo vede mai. L'host vuole che il malus si veda sempre, per primo, e che la reazione
naturale sia prenderne atto (OK), non contestare.

## Obiettivi
- Pop-up MALUS con tasto principale **OK** (chiude); "Contesta" secondario (stile testo, sotto OK),
  porta a /malus come oggi. Niente chiusura automatica.
- All'apertura dell'app compaiono in fila i malus non ancora visti su questo dispositivo, uno alla volta.
- Precedenza: finché c'è un malus da vedere, allarme missione, bonus e toast aspettano; dopo OK passano.
- Nella lista "I miei malus" il tasto Contesta diventa secondario (coerenza visiva).

## Non obiettivi
- Nessuna modifica al database né alla logica di contestazione.
- Nessuna sincronizzazione del "visto" tra dispositivi.

## Approcci
- **localStorage (scelto)**: come `seen-alarms` per l'allarme missione; nessuna migrazione.
  Limite: su un altro telefono / dati cancellati un malus già visto ricompare una volta.
- DB (colonna seen): vale su tutti i dispositivi ma richiede migrazione in produzione. Scartato:
  costo non giustificato. `notifications.read_at` non va bene perché lo imposta la campanella.

## Come
- Il layout guest passa già le ultime 20 notifiche: aggiungere `kind` alla select e passare a
  `NotificationListener` le notifiche `kind = 'malus'` iniziali; quelle non viste (store
  `seen-malus` in localStorage, stesso schema di `seen-alarms`) entrano in `malusQueue` al mount.
- OK / Contesta / Escape segnano il malus come visto.
- Precedenza: piccolo store client condiviso ("malus in corso" sì/no) che `MissionAlarm` legge:
  non apre finché un malus è in coda. I toast arrivati durante il malus restano in attesa e
  partono dopo. Il bonus aspetta già dietro al malus.

## Lasciato a chi implementa
Nomi dei file/store, stile esatto del tasto secondario (coerente con il tema VV), test.

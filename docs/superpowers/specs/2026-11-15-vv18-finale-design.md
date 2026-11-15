# VV18: classifica sbloccata e fine serata (pezzo 5)

Riferimenti:
- scheda `VV18-specifica-layout.pdf`, sezioni 14–15;
- bozza `.superpowers/brainstorm/piece5/vv18-finale.html`.

## Decisioni prese con l'host

### Sblocco

La prima volta che un invitato apre Classifica dopo che l'host l'ha resa pubblica, compare per circa 2 secondi una schermata:
- in alto "VV18 // SISTEMA";
- al centro un lucchetto aperto e "CLASSIFICA SBLOCCATA";
- sotto "Il podio sta per apparire…";
- qualche particella viola.

Compare una sola volta per telefono.

### Podio

- Primo posto al centro, più grande e con bagliore viola. Secondo a sinistra, terzo a destra.
- Per ognuno: foto (o iniziale), soprannome, posizione e punti.
- I gradini compaiono in ordine: 3°, poi 2°, poi 1°.
- Sotto il podio c'è la lista completa. La riga dell'utente è evidenziata in viola, con "(tu)".
- A serata chiusa il titolo è "CLASSIFICA FINALE", altrimenti "CLASSIFICA".

### Proiettore

La modalità proiettore della dashboard (`/host/leaderboard?proiettore=1`) usa lo stesso podio in grande, con lo stesso ingresso in sequenza, nello stile VV18 scuro. Le altre pagine dell'host restano invariate.

### Home a serata chiusa

- Titolo "VV18 // MISSIONI TERMINATE".
- Sottotitolo "Il sistema è stato disattivato. Grazie per aver giocato."
- Punti finali personali e numero di missioni completate.
- Pulsante "VEDI LA CLASSIFICA" se la classifica è pubblica; altrimenti la frase "La classifica verrà svelata a breve."
- Pulsante "ARCHIVIO MISSIONI", che porta a Missioni con il filtro Archivio.
- Una breve animazione di particelle viola, non insistente.
- Gli invii sono già bloccati a serata chiusa.

## Note

Le animazioni partono solo se il dispositivo non chiede movimento ridotto. La modalità completa arriva nel pezzo 6.

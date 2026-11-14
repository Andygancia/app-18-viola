# Soprannome e foto profilo degli invitati

## Perché

L'host conosce il nome vero degli invitati prima della festa e lo usa, insieme al PIN, per farli entrare. Il soprannome invece lo sceglie l'invitato. È il nome con cui l'app lo chiama e quello che compare in classifica. La foto profilo rende la classifica più riconoscibile.

## Decisioni prese con l'host

- **Login:** resta invariato (nome + PIN). Il nome vero (`display_name`) continua a servire alla verifica e l'invitato non lo può cambiare.
- **Primo accesso:** dopo il login, finché l'invitato non ha un soprannome, vede solo la schermata "Come vuoi farti chiamare?". Il soprannome è obbligatorio, la foto facoltativa.
- **Lato invitato:** l'invitato vede solo soprannomi. Vale per il saluto in home ("Ciao <soprannome>!"), per la classifica (anche la pagina classifica dell'host, che può essere proiettata) e per i compagni di squadra.
- **Dashboard dell'host:** mostra il nome vero, con il soprannome tra parentesi se c'è: "Marco Rossi (Pippo)". Vale per invitati, canzoni, foto, revisione, missioni, "Chi riceve cosa" e archivio serate.

## Proposte dell'assistente approvate dall'host

- **Soprannome:**
  - da 2 a 20 caratteri dopo aver tolto gli spazi ai lati;
  - unico tra gli invitati, senza distinguere maiuscole e minuscole;
  - se è già preso, compare il messaggio "Questo soprannome è già preso".
- **Modifiche successive:**
  - l'invitato può cambiare soprannome e foto da un riquadro "Il tuo profilo" in home;
  - l'host, dalla pagina Invitati, può solo togliere il soprannome e/o la foto (moderazione);
  - se l'host toglie il soprannome, al prossimo accesso l'invitato rivede la schermata iniziale.
- **Foto:**
  - **preparazione:** viene ritagliata quadrata al centro e ridotta sul telefono, in JPEG da circa 512 px;
  - **archivio:** finisce in un bucket privato `avatars`, separato dalle prove. Ogni utente autenticato può leggerlo, ma ciascun invitato scrive solo la propria cartella. Si vede tramite link firmati, mai link pubblici;
  - **in classifica:** compare un tondino accanto al soprannome. Chi non ha foto ha un tondino con l'iniziale.
- **Invitati già esistenti:** la schermata compare al loro prossimo accesso.
- **Reset serata:** svuota anche il bucket `avatars`.
- **Salva serata:** l'archivio registra anche il soprannome e lo mostra come "nome (soprannome)".
- **Passkey (Face ID):** il nome mostrato dal sistema resta quello vero.

## Approcci considerati

1. **Foto in un bucket pubblico:** è il più semplice, ma chiunque abbia il link vede foto di minorenni. Scartato.
2. **Soprannome scelto dall'host:** l'host non lo conosce prima della festa. Scartato.
3. **Onboarding dell'invitato con bucket privato e link firmati (scelto).**

## Dati

- **Colonne nuove in `profiles`:**
  - `nickname text null`, con check sulla lunghezza da 2 a 20 dopo il trim;
  - indice unico su `lower(nickname)`;
  - `avatar_path text null`.
- **Permessi di modifica:** un invitato può aggiornare solo `nickname` e `avatar_path` del proprio profilo. Il permesso di update su `display_name` per gli utenti autenticati va tolto.
- **Archivio serate:** nuova colonna `saved_evening_guests.nickname text null`.
- **Bucket `avatars`:** privato, solo `image/jpeg`, massimo 2 MB.

## Lasciato a chi implementa

Layout della schermata, nomi dei componenti e struttura interna delle query.

## Aggiunta: le foto restano se l'account viene eliminato

Decisioni prese con l'host:

- Quando l'host elimina un invitato, le sue foto delle missioni e le relative prove restano.
- In Foto ogni foto continua a mostrare il titolo della missione e "nome (soprannome)", che vengono salvati al momento dell'eliminazione, e resta scaricabile, anche nello zip.
- Le foto si cancellano solo con il cestino in Foto o con il Reset serata, che continua a cancellare tutto.
- Le prove individuali dell'invitato eliminato non danno più punti e spariscono da Revisione.
- Le prove di missioni di gruppo che aveva consegnato restano alla squadra, punti compresi.
- La foto profilo dell'invitato eliminato si cancella insieme all'account. È una proposta dell'assistente: l'host non ha obiettato.

Approccio scelto:

- i riferimenti da prova a invitato e da prova ad assegnazione diventano "set null" invece di "cascade";
- un trigger, prima della cancellazione del profilo, salva titolo missione ed etichetta dell'autore.

L'alternativa (copiare le foto in un archivio separato) è stata scartata perché duplica Foto e cestino.

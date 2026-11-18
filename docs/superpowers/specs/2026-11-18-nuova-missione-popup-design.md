# Nuova missione da popup (+) — design breve

**Perché:** in /host/missions il form "Nuova missione" occupa spazio fisso sopra la tabella. Come per gli invitati (`/host/guests`, `GuestAdmin.tsx`), va aperto solo quando serve da un + attaccato alla tabella "Missioni create".

**Cosa cambia**
- Il form fisso "Nuova missione" sparisce dalla pagina; schede per tipo e riquadro "Senza missione specifica" restano.
- Nel riquadro "Missioni create", a destra del titolo, un + rotondo (stesso stile del + invitati, `aria-label` = titolo popup).
- Il + apre un popup (stesso schema del popup invitati: sfondo scuro, Esc e tocco sullo sfondo chiudono) intitolato per tipo: "Nuova missione individuale" / "Nuova missione specifica" / "Nuova missione di gruppo" / "Nuovo duello".
- Dentro: gli stessi campi del form attuale, tasti Annulla e Salva. Il popup scorre se più alto dello schermo.
- Salvataggio riuscito → popup chiuso, la missione compare in tabella. Errore → popup resta aperto col messaggio.
- Caso raro "creata ma chi la riceve non salvato": il popup resta aperto col messaggio "Missione creata, ma chi la riceve non è stato salvato: sistemalo nella sua riga in tabella." (scelta mia: chiudendo, il messaggio non si vedrebbe).

**Non obiettivi:** niente migrazioni, niente campi nuovi.

**Approcci:** popup (scelto, come invitati) vs riquadro che si apre sopra la tabella (scartato: l'utente ha chiesto lo stesso schema degli invitati).

# Host VV18 — passo 2 (pagine interne)

## Perché
Il passo 1 (menu laterale, tema scuro, Dashboard) è online. Le 13 pagine interne sono ancora chiare dentro un riquadro bianco: stonano con la cornice scura. L'host vuole tutta l'area host in stile VV18, senza animazioni pesanti né emoji.

## Obiettivi
- Tutte le pagine sotto `/host/*` (Fasi, Invitati + scheda invitato, Missioni, Piano, Revisione, Assegna punti, Classifica, Foto, Canzoni, Info, QR, Serate + dettaglio serata, Impostazioni) e i loro componenti in `src/components/host/` passano al tema scuro VV18.
- Il riquadro bianco (`HostContent`) sparisce: le pagine stanno direttamente sullo sfondo scuro come la Dashboard.
- Un set di **pezzi condivisi** usato da tutte le pagine, così sono coerenti e si cambiano in un posto solo.
- Dove aiuta, icone a linea sottile già presenti (`src/components/vv/icons.tsx`) nei titoli di pagina e nelle sezioni; nessuna emoji.

## Non-obiettivi
- Nessun cambio di comportamento, testi, flussi, conferme o dati: solo aspetto.
- Il proiettore (`/host/leaderboard?proiettore=1`) resta com'è.
- Le pagine invitato non si toccano.

## Anti-obiettivi
- Testo poco leggibile (contrasto basso), stati rosso/verde/ambra che si confondono.
- Stampa del QR rovinata: deve stampare nero su bianco come oggi.
- Animazioni oltre transizioni colore/opacità ≤150 ms; nuove librerie.

## Approcci
- **A (scelto): pezzi condivisi + conversione per sezione.** Classi componente CSS `hv-*` in `globals.css` (come le `vv-*` esistenti) e conversione delle pagine a gruppi.
- B: sovrascrittura CSS globale dei colori chiari — scartato: fragile su bottoni neri, stati colorati e popup.
- C: sostituzione colori file per file senza pezzi condivisi — scartato: incoerente e costoso da modificare.

## Pezzi condivisi (in `@layer components` di `src/app/globals.css`) — *scelte mie*
Più compatti delle `vv-*` invitato (l'host usa un portatile):
- `hv-page-title` (font display, 24px) e `hv-section-title`.
- `hv-card` (sfondo `--vv-card`, bordo `--vv-card2`, raggio 16px, padding 16px); `hv-card-inner` (sfondo `--vv-card2`, raggio 12px) per box dentro le card.
- Bottoni, altezza ~40px: `hv-btn` (viola, primario), `hv-btn-quiet` (contorno), `hv-btn-danger` (rosso `--vv-ko`), `hv-btn-sm` (variante piccola), `hv-link` (lilla sottolineato).
- Campi: `hv-input` (input/select/textarea scuri, bordo `--vv-card2`, focus lilla), `hv-label`, `hv-check` (accent viola per checkbox/radio).
- `hv-table` (righe con separatori sottili, intestazione `--vv-text2` maiuscoletto, hover riga).
- Badge/pillole: `hv-badge` + `hv-badge-ok|warn|ko|muted|accent`.
- Avvisi: `hv-note-warn|ko|ok|info` (sfondo tenue del colore, testo chiaro).
- Popup: `hv-dialog` (pannello `--vv-card`, bordo, ombra) e `hv-backdrop`.
- Testo secondario: classi Tailwind già esistenti `text-vv-text2`, errori `text-vv-ko`.
- Toggle (`ToggleButton`) e segmenti (selettori tipo Navetta) con stato attivo viola.

Mappa per chi converte: `bg-white`/`border-zinc-200` → `hv-card`; `bg-zinc-50/100` → `hv-card-inner`; `text-zinc-900` → (eredita testo chiaro); `text-zinc-600/700/500` → `text-vv-text2`; `bg-zinc-900 text-white` → `hv-btn`; `border-zinc-300` bottone → `hv-btn-quiet`; rossi → `hv-btn-danger`/`text-vv-ko`; verdi → ok; ambra → warn.

## Stampa
QR (e qualunque pagina stampata): in stampa sfondo bianco e testo nero (varianti `print:`), menu nascosto come oggi.

## Verifica
- Test unitario di guardia: nessuna classe `zinc-*`, `bg-white`, `text-black` resta in `src/app/host/**` e `src/components/host/**`, salvo varianti `print:` e il proiettore (eccezioni esplicite nel test).
- Controllo nel browser di ogni sezione su portatile e telefono, stampa del QR (anteprima), proiettore invariato.

## Lasciato al builder
Valori esatti di spaziatura/ombre, quali icone nei titoli, piccoli aggiustamenti di layout per leggibilità.

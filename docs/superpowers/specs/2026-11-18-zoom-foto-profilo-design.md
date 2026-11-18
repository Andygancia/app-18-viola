# Zoom foto profilo (header invitato) — design

## Intento
L'invitato tocca la sua piccola foto profilo accanto al nome nell'header e la vede ingrandita, rotonda, al centro dello schermo.

## Obiettivi
- Avatar nell'header (`src/components/vv/GuestHeader.tsx`) toccabile quando c'è una foto.
- Overlay a schermo intero: sfondo scuro + leggera sfocatura, foto rotonda centrata (~70vw, max ~300px), bordo viola VV18, piccola animazione di ingrandimento (assente con "Animazioni ridotte" / prefers-reduced-motion, come il resto dell'app).
- Chiusura: **solo tocco ovunque** (deciso dall'utente). Niente ✕. (Esc da tastiera: chiamata del builder, innocua.)
- Overlay con `role="dialog"` + `aria-modal="true"` così lo swipe tra schede (useSwipeBetweenTabs / SwipeTabs) resta bloccato.

## Non-obiettivi
- Foto in classifica, podio, pagine host: invariate.
- Nessuna modifica a DB / migrazioni.
- Senza foto (iniziale): nessun tocco, nessun overlay.

## Approcci
1. **Overlay client in GuestHeader (scelto)**: stato locale, `<button>` attorno all'Avatar, overlay fisso. Minimo, nessuna dipendenza.
2. Componente Avatar generico zoomabile ovunque: scartato, l'utente ha chiesto solo l'header.
3. Libreria lightbox: scartata, eccessiva per una foto.

## Lasciato al builder
Nome/posizione del componente overlay, classi esatte dell'animazione (riusare i pattern reduced-motion esistenti), label accessibile del bottone (es. "Ingrandisci foto profilo").

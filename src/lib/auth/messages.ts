export const AUTH_MESSAGES = {
  invalid_credentials: "Nome o PIN errati",
  locked: "Troppi tentativi, riprova tra qualche minuto",
  blocked: "Troppi tentativi. Chiedi all'host di sbloccarti.",
  rate_limited: "Troppi tentativi, riprova tra un minuto",
  disabled: "Accesso disabilitato. Chiedi all'organizzatore.",
  network: "Connessione assente o errore, riprova",
  unknown: "Qualcosa è andato storto, riprova",
} as const;

export const GUEST_MESSAGES = {
  invalid_name: "Inserisci un nome (massimo 40 caratteri)",
  invalid_pin: "Il PIN deve avere 4 cifre",
  name_taken: "Esiste già un invitato con questo nome",
  pin_taken: "Questo PIN è già usato, scegline un altro",
  host_code: "Il codice dell'host si cambia da Impostazioni",
} as const;

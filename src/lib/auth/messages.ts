import type { RegisterError } from "./register";

export type LoginError = "invalid_credentials";

export const AUTH_MESSAGES: Record<RegisterError | LoginError | "network", string> = {
  invalid_code: "QR non valido, chiedi all'organizzatore",
  username_taken: "Username già in uso — se è il tuo, accedi",
  created_login_failed: "Account creato, accedi con username e PIN",
  rate_limited: "Troppi tentativi, riprova tra un minuto",
  invalid_username:
    "Username: 3–20 caratteri, solo lettere, numeri, punto e underscore",
  invalid_pin: "Il PIN deve avere 6 cifre",
  invalid_name: "Inserisci il tuo nome (massimo 40 caratteri)",
  invalid_credentials: "Username o PIN errati",
  network: "Connessione assente o errore, riprova",
  unknown: "Qualcosa è andato storto, riprova",
};

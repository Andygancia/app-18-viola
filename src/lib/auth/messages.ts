import type { RegisterError } from "./register";

export type LoginError = "invalid_credentials";

export const AUTH_MESSAGES: Record<RegisterError | LoginError, string> = {
  invalid_code: "QR non valido, chiedi all'organizzatore",
  username_taken: "Username già in uso",
  invalid_username:
    "Username: 3–20 caratteri, solo lettere, numeri, punto e underscore",
  invalid_pin: "Il PIN deve avere 6 cifre",
  invalid_name: "Inserisci il tuo nome (massimo 40 caratteri)",
  invalid_credentials: "Username o PIN errati",
  unknown: "Qualcosa è andato storto, riprova",
};

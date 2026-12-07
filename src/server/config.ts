/** Otwarta rejestracja jest domyślnie włączona; OPEN_REGISTRATION=false zostawia tylko rejestrację z zaproszenia. */
export function openRegistration() {
  return process.env.OPEN_REGISTRATION !== "false";
}

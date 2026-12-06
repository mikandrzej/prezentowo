/** Błąd, którego komunikat można bezpiecznie pokazać użytkownikowi. */
export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppError";
  }
}

/** Ten sam komunikat dla "nie istnieje" i "brak dostępu", żeby nie zdradzać istnienia zasobu. */
export class NotFoundError extends AppError {
  constructor() {
    super("Nie znaleziono.");
    this.name = "NotFoundError";
  }
}

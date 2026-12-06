/**
 * Tworzy konto administratora albo nadaje rolę istniejącemu kontu.
 * Użycie: npm run admin:create -- --login jan --email jan@example.com [--name "Jan"] [--password ...]
 * Bez --password hasło zostanie wygenerowane i trzeba je zmienić po pierwszym logowaniu.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { db } from "../src/server/db";
import { hashPassword, normalizeEmail, normalizeLogin, registerUser, temporaryPassword } from "../src/server/users";

async function main() {
  const { values } = parseArgs({
    options: {
      login: { type: "string" },
      email: { type: "string" },
      name: { type: "string" },
      password: { type: "string" },
    },
  });
  if (!values.login || !values.email) {
    console.error('Użycie: npm run admin:create -- --login jan --email jan@example.com [--name "Jan"] [--password haslo]');
    process.exit(1);
  }
  const login = normalizeLogin(values.login);
  const email = normalizeEmail(values.email)!;
  const existing = await db.user.findUnique({ where: { login } });
  if (existing) {
    await db.user.update({ where: { id: existing.id }, data: { isAdmin: true, email } });
    console.log(`Konto ${login} jest teraz administratorem.`);
    return;
  }
  const password = values.password ?? temporaryPassword();
  const user = await registerUser({ login, email, displayName: values.name ?? values.login, password, isAdmin: true });
  if (!values.password) {
    await db.user.update({ where: { id: user.id }, data: { mustChangePassword: true, passwordHash: await hashPassword(password) } });
    console.log(`Utworzono administratora ${login}. Hasło tymczasowe: ${password}`);
  } else {
    console.log(`Utworzono administratora ${login}.`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

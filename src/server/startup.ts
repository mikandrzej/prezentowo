import { db } from "./db";
import { hashPassword, normalizeEmail, normalizeLogin, registerUser } from "./users";
import { sendReservationReminders } from "./claims";

/**
 * Tworzy pierwszego administratora ze zmiennych ADMIN_LOGIN / ADMIN_EMAIL / ADMIN_PASSWORD,
 * jeśli w bazie nie ma jeszcze żadnego administratora. Hasło trzeba zmienić po pierwszym logowaniu.
 */
async function bootstrapAdmin() {
  const login = process.env.ADMIN_LOGIN;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!login || !email || !password) return;
  if ((await db.user.count({ where: { isAdmin: true } })) > 0) return;
  const existing = await db.user.findUnique({ where: { login: normalizeLogin(login) } });
  if (existing) {
    await db.user.update({ where: { id: existing.id }, data: { isAdmin: true, email: normalizeEmail(email) } });
  } else {
    const user = await registerUser({ login, email, password, displayName: process.env.ADMIN_NAME || login, isAdmin: true });
    await db.user.update({ where: { id: user.id }, data: { mustChangePassword: true, passwordHash: await hashPassword(password) } });
  }
  console.log(`[prezentowo] Utworzono administratora "${normalizeLogin(login)}".`);
}

/** Wbudowany harmonogram przypomnień — nie trzeba konfigurować zewnętrznego crona. */
function scheduleReminders() {
  const hours = Number(process.env.REMINDERS_INTERVAL_HOURS ?? 6);
  if (!(hours > 0)) return;
  const tick = () =>
    sendReservationReminders()
      .then((n) => n > 0 && console.log(`[prezentowo] Wysłano przypomnień: ${n}`))
      .catch((e) => console.error("[prezentowo] Błąd przypomnień", e));
  setTimeout(tick, 60_000).unref();
  setInterval(tick, hours * 3600_000).unref();
}

export async function onServerStart() {
  try {
    await bootstrapAdmin();
  } catch (e) {
    console.error("[prezentowo] Nie udało się utworzyć administratora", e);
  }
  scheduleReminders();
}

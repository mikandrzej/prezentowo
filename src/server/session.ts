import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, deleteSession, userFromSessionToken } from "./users";

export const SESSION_COOKIE = "prezentowo_session";

export async function startSession(userId: string) {
  const { token, expiresAt } = await createSession(userId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.APP_URL?.startsWith("http://"),
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(token);
  jar.delete(SESSION_COOKIE);
}

/** Zalogowany użytkownik albo null (jedno zapytanie na żądanie). */
export const currentUser = cache(async () => {
  const jar = await cookies();
  return userFromSessionToken(jar.get(SESSION_COOKIE)?.value);
});

/** Wymaga zalogowania. Wymusza zmianę hasła tymczasowego. */
export async function requireUser(opts: { allowPasswordChange?: boolean } = {}) {
  const user = await currentUser();
  if (!user) redirect("/logowanie");
  if (user.mustChangePassword && !opts.allowPasswordChange) redirect("/zmien-haslo");
  return user;
}

/** Token bieżącej sesji (np. żeby zostawić ją przy wylogowaniu pozostałych urządzeń). */
export async function currentSessionToken() {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value ?? null;
}

import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { db } from "./db";
import { AppError } from "./errors";

export const SESSION_DAYS = 30;
const LOGIN_RE = /^[a-z0-9._-]{3,32}$/;

export function normalizeLogin(login: string) {
  return login.trim().toLowerCase();
}

export function validateLogin(login: string) {
  if (!LOGIN_RE.test(login)) {
    throw new AppError("Login: 3–32 znaki, małe litery, cyfry, kropka, myślnik lub podkreślnik.");
  }
}

export function validatePassword(password: string) {
  if (password.length < 8) throw new AppError("Hasło musi mieć co najmniej 8 znaków.");
  if (password.length > 200) throw new AppError("Hasło jest za długie.");
}

export function normalizeEmail(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  if (!e) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw new AppError("Nieprawidłowy adres email.");
  return e;
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function temporaryPassword() {
  // bez łatwych do pomylenia znaków
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(12);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

async function ensureEmailFree(email: string | null, exceptUserId?: string) {
  if (!email) return;
  const other = await db.user.findUnique({ where: { email } });
  if (other && other.id !== exceptUserId) throw new AppError("Ten adres email jest już używany.");
}

export async function registerUser(input: {
  login: string;
  displayName: string;
  password: string;
  email?: string | null;
  isAdmin?: boolean;
}) {
  const login = normalizeLogin(input.login);
  validateLogin(login);
  validatePassword(input.password);
  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 60) throw new AppError("Podaj nazwę (do 60 znaków).");
  const email = normalizeEmail(input.email);
  if (input.isAdmin && !email) throw new AppError("Administrator musi mieć adres email.");
  if (await db.user.findUnique({ where: { login } })) throw new AppError("Ten login jest już zajęty.");
  await ensureEmailFree(email);

  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { login, displayName, email, passwordHash, isAdmin: input.isAdmin ?? false },
    });
    await tx.person.create({
      data: { name: displayName, linkedUserId: user.id, managers: { create: { userId: user.id } } },
    });
    return user;
  });
}

export async function verifyCredentials(loginRaw: string, password: string) {
  const user = await db.user.findUnique({ where: { login: normalizeLogin(loginRaw) } });
  // porównanie wykonujemy zawsze, żeby czas odpowiedzi nie zdradzał istnienia loginu
  const hash = user?.passwordHash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali";
  const ok = await bcrypt.compare(password, hash);
  return ok && user ? user : null;
}

export async function createSession(userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await db.session.create({ data: { id: sha256(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function userFromSessionToken(token: string | undefined | null) {
  if (!token) return null;
  const session = await db.session.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return session.user;
}

export async function deleteSession(token: string) {
  await db.session.deleteMany({ where: { id: sha256(token) } });
}

export async function changePassword(userId: string, current: string | null, next: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.mustChangePassword) {
    if (!current || !(await bcrypt.compare(current, user.passwordHash))) {
      throw new AppError("Obecne hasło jest nieprawidłowe.");
    }
  }
  validatePassword(next);
  if (await bcrypt.compare(next, user.passwordHash)) throw new AppError("Nowe hasło musi się różnić od obecnego.");
  await db.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(next), mustChangePassword: false },
  });
}

export async function updateProfile(
  userId: string,
  input: { displayName: string; email: string | null; emailNotifications: boolean },
) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 60) throw new AppError("Podaj nazwę (do 60 znaków).");
  const email = normalizeEmail(input.email);
  if (user.isAdmin && !email) throw new AppError("Administrator musi mieć adres email.");
  await ensureEmailFree(email, userId);
  await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: { displayName, email, emailNotifications: input.emailNotifications },
    }),
    db.person.updateMany({ where: { linkedUserId: userId }, data: { name: displayName } }),
  ]);
}

// ——— Administracja ———

async function requireAdmin(adminId: string) {
  const admin = await db.user.findUnique({ where: { id: adminId } });
  if (!admin?.isAdmin) throw new AppError("Brak uprawnień administratora.");
  return admin;
}

export async function adminListUsers(adminId: string) {
  await requireAdmin(adminId);
  return db.user.findMany({
    orderBy: { login: "asc" },
    select: { id: true, login: true, displayName: true, email: true, isAdmin: true, mustChangePassword: true, createdAt: true },
  });
}

/** Ustawia hasło tymczasowe, unieważnia sesje i zwraca hasło (do pokazania raz). */
export async function adminResetPassword(adminId: string, userId: string) {
  await requireAdmin(adminId);
  const password = temporaryPassword();
  await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(password), mustChangePassword: true },
    }),
    db.session.deleteMany({ where: { userId } }),
  ]);
  return password;
}

export async function adminSetAdmin(adminId: string, userId: string, isAdmin: boolean) {
  await requireAdmin(adminId);
  if (adminId === userId) throw new AppError("Nie możesz zmienić własnej roli administratora.");
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (isAdmin && !user.email) throw new AppError("Administratorem może zostać tylko konto z adresem email.");
  await db.user.update({ where: { id: userId }, data: { isAdmin } });
}

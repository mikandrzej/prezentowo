import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { db } from "./db";
import { AppError } from "./errors";
import { appUrl, mailEnabled, sendMail } from "./mail";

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
  /** rejestracja przez stronę wymaga emaila (potrzebny do resetu hasła) */
  requireEmail?: boolean;
  /** false = konto czeka na potwierdzenie emaila (domyślnie potwierdzone, np. konta tworzone przez administratora) */
  verified?: boolean;
}) {
  const login = normalizeLogin(input.login);
  validateLogin(login);
  validatePassword(input.password);
  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 60) throw new AppError("Podaj nazwę (do 60 znaków).");
  const email = normalizeEmail(input.email);
  if (input.isAdmin && !email) throw new AppError("Administrator musi mieć adres email.");
  if (input.requireEmail && !email) throw new AppError("Podaj adres email — przyda się, gdy zapomnisz hasła.");
  await deleteStaleUnverified(login, email);
  if (await db.user.findUnique({ where: { login } })) throw new AppError("Ten login jest już zajęty.");
  await ensureEmailFree(email);

  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        login,
        displayName,
        email,
        passwordHash,
        isAdmin: input.isAdmin ?? false,
        emailVerifiedAt: input.verified === false ? null : new Date(),
      },
    });
    await tx.person.create({
      data: { name: displayName, linkedUserId: user.id, managers: { create: { userId: user.id } } },
    });
    return user;
  });
}

/** Szuka konta po loginie albo adresie email. */
export function findUserByLoginOrEmail(identifier: string) {
  const id = identifier.trim().toLowerCase();
  if (!id) return Promise.resolve(null);
  return id.includes("@") ? db.user.findUnique({ where: { email: id } }) : db.user.findUnique({ where: { login: id } });
}

export async function verifyCredentials(loginRaw: string, password: string) {
  const user = await findUserByLoginOrEmail(loginRaw);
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

export async function deleteOtherSessions(userId: string, keepToken?: string | null) {
  await db.session.deleteMany({ where: { userId, ...(keepToken ? { id: { not: sha256(keepToken) } } : {}) } });
}

// ——— Potwierdzanie emaila ———

export const VERIFY_TOKEN_HOURS = 48;
const UNVERIFIED_KEEP_DAYS = 7;

/** Niepotwierdzone konto sprzed tygodnia nie blokuje loginu ani emaila. */
async function deleteStaleUnverified(login: string, email: string | null) {
  await db.user.deleteMany({
    where: {
      emailVerifiedAt: null,
      createdAt: { lt: new Date(Date.now() - UNVERIFIED_KEEP_DAYS * 24 * 3600 * 1000) },
      OR: [{ login }, ...(email ? [{ email }] : [])],
    },
  });
}

/** Wysyła mail z linkiem potwierdzającym. Zwraca false, gdy SMTP nie jest skonfigurowany. */
export async function sendVerificationEmail(userId: string, inviteToken?: string | null) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.email || user.emailVerifiedAt) return false;
  const token = randomToken();
  await db.emailVerificationToken.create({
    data: {
      id: sha256(token),
      userId,
      inviteToken: inviteToken || null,
      expiresAt: new Date(Date.now() + VERIFY_TOKEN_HOURS * 3600 * 1000),
    },
  });
  const link = appUrl(`/potwierdz-email/${token}`);
  if (!mailEnabled()) {
    console.warn(`Potwierdzenie emaila dla ${user.login}: SMTP nie jest skonfigurowany, mail nie został wysłany.`);
    if (process.env.NODE_ENV !== "production") console.warn(`Link (tylko w trybie deweloperskim): ${link}`);
    return false;
  }
  await sendMail(
    user.email,
    "Prezentowo: potwierdź adres email",
    [
      `Cześć ${user.displayName}!`,
      `Dziękujemy za założenie konta „${user.login}” w Prezentowo. Żeby z niego korzystać, potwierdź adres email (link ważny ${VERIFY_TOKEN_HOURS} godziny):\n${link}`,
      "Jeśli to nie ty zakładałeś/aś konto, zignoruj tę wiadomość.",
    ].join("\n\n"),
  );
  return true;
}

/** Ponowne wysłanie linku; zawsze kończy się tak samo, żeby nie zdradzać, czy konto istnieje. */
export async function resendVerification(identifier: string) {
  const user = await findUserByLoginOrEmail(identifier);
  if (!user?.email || user.emailVerifiedAt) return;
  const recent = await db.emailVerificationToken.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  if (recent.filter((t) => t.createdAt > new Date(Date.now() - 3600 * 1000)).length >= 3) return;
  await sendVerificationEmail(user.id, recent.find((t) => t.inviteToken)?.inviteToken);
}

export async function findValidVerificationToken(token: string) {
  if (!token) return null;
  const row = await db.emailVerificationToken.findUnique({
    where: { id: sha256(token) },
    include: { user: { select: { id: true, login: true, displayName: true, email: true, emailVerifiedAt: true } } },
  });
  if (!row || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}

/** Potwierdza email z jednorazowego linku. Zwraca konto i ewentualne zaproszenie do grona. */
export async function confirmEmail(token: string) {
  const row = await findValidVerificationToken(token);
  if (!row) throw new AppError("Link jest nieważny, wygasł albo został już użyty.");
  await db.$transaction(async (tx) => {
    const used = await tx.emailVerificationToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count !== 1) throw new AppError("Link został już użyty.");
    await tx.emailVerificationToken.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } });
    await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: row.user.emailVerifiedAt ?? new Date() } });
  });
  return { userId: row.userId, inviteToken: row.inviteToken };
}

// ——— Zapomniane hasło ———

export const RESET_TOKEN_MINUTES = 60;
const RESET_MAX_PER_HOUR = 3;

/**
 * Wysyła mail z jednorazowym linkiem do ustawienia nowego hasła.
 * Zawsze kończy się tak samo, żeby nie zdradzać, czy konto istnieje.
 */
export async function requestPasswordReset(identifier: string) {
  const user = await findUserByLoginOrEmail(identifier);
  if (!user?.email) return;
  const recent = await db.passwordResetToken.count({
    where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 3600 * 1000) } },
  });
  if (recent >= RESET_MAX_PER_HOUR) return;
  const token = randomToken();
  await db.passwordResetToken.create({
    data: { id: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000) },
  });
  const link = appUrl(`/reset-hasla/${token}`);
  if (!mailEnabled()) {
    console.warn(`Reset hasła dla ${user.login}: SMTP nie jest skonfigurowany, mail nie został wysłany.`);
    if (process.env.NODE_ENV !== "production") console.warn(`Link (tylko w trybie deweloperskim): ${link}`);
    return;
  }
  await sendMail(
    user.email,
    "Prezentowo: ustaw nowe hasło",
    [
      `Cześć ${user.displayName}!`,
      `Ktoś (mamy nadzieję, że ty) poprosił o zmianę hasła do konta „${user.login}” w Prezentowo.`,
      `Aby ustawić nowe hasło, otwórz link (ważny ${RESET_TOKEN_MINUTES} minut, działa jeden raz):\n${link}`,
      "Jeśli to nie ty, zignoruj tę wiadomość — hasło się nie zmieni.",
    ].join("\n\n"),
  );
}

/** Ważny token resetu hasła (z kontem) albo null. */
export async function findValidResetToken(token: string) {
  if (!token) return null;
  const row = await db.passwordResetToken.findUnique({
    where: { id: sha256(token) },
    include: { user: { select: { id: true, login: true, displayName: true } } },
  });
  if (!row || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}

/** Ustawia nowe hasło z jednorazowego linku; unieważnia link, pozostałe linki i wszystkie sesje. */
export async function resetPasswordWithToken(token: string, password: string) {
  validatePassword(password);
  const row = await findValidResetToken(token);
  if (!row) throw new AppError("Link jest nieważny, wygasł albo został już użyty. Poproś o nowy.");
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    // warunek usedAt: null chroni przed dwukrotnym użyciem tego samego linku równolegle
    const used = await tx.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count !== 1) throw new AppError("Link został już użyty. Poproś o nowy.");
    await tx.passwordResetToken.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } });
    const u = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
    await tx.user.update({
      where: { id: row.userId },
      // link z maila potwierdza też, że adres należy do użytkownika
      data: { passwordHash, mustChangePassword: false, emailVerifiedAt: u.emailVerifiedAt ?? new Date() },
    });
    await tx.session.deleteMany({ where: { userId: row.userId } });
  });
  return row.user;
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
    select: {
      id: true,
      login: true,
      displayName: true,
      email: true,
      isAdmin: true,
      mustChangePassword: true,
      emailVerifiedAt: true,
      createdAt: true,
    },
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

/** Ręczne potwierdzenie konta, np. gdy mail nie dotarł. */
export async function adminVerifyEmail(adminId: string, userId: string) {
  await requireAdmin(adminId);
  await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
}

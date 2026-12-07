import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import * as users from "@/server/users";
import * as persons from "@/server/persons";
import * as wishes from "@/server/wishes";
import * as claims from "@/server/claims";
import * as circles from "@/server/circles";
import * as account from "@/server/account";

async function reset() {
  await db.$executeRawUnsafe(
    'TRUNCATE "Notification","ChatMessage","ClaimContribution","Claim","Wish","Invite","CircleMember","Circle","PersonViewer","PersonCircle","PersonManager","Person","PasswordResetToken","EmailVerificationToken","Session","User" CASCADE',
  );
}

async function user(login: string, extra: { email?: string; isAdmin?: boolean } = {}) {
  return users.registerUser({ login, displayName: login[0].toUpperCase() + login.slice(1), password: "haslo1234", ...extra });
}

async function selfPerson(userId: string) {
  return db.person.findUniqueOrThrow({ where: { linkedUserId: userId } });
}

async function notificationsOf(userId: string) {
  return db.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
}

/** Anna zakłada grono "Rodzina", Bartek i Celina dołączają przez link. */
async function family() {
  const anna = await user("anna");
  const bartek = await user("bartek");
  const celina = await user("celina");
  const circle = await circles.createCircle(anna.id, "Rodzina");
  const invite = await circles.createInvite(anna.id, circle.id);
  await circles.joinCircleWithInvite(bartek.id, invite.token);
  await circles.joinCircleWithInvite(celina.id, invite.token);
  return { anna, bartek, celina, circle, annaPerson: await selfPerson(anna.id) };
}

beforeEach(reset);

describe("konta i sesje", () => {
  it("rejestracja tworzy osobę 'ja' i loguje", async () => {
    const u = await user("Jan.Kowalski");
    expect(u.login).toBe("jan.kowalski");
    const p = await selfPerson(u.id);
    expect(p.name).toBe("Jan.Kowalski");
    expect(await users.verifyCredentials("JAN.kowalski", "haslo1234")).not.toBeNull();
    expect(await users.verifyCredentials("jan.kowalski", "zle-haslo")).toBeNull();
    const { token } = await users.createSession(u.id);
    expect((await users.userFromSessionToken(token))?.id).toBe(u.id);
  });

  it("login jest unikalny", async () => {
    await user("anna");
    await expect(user("ANNA")).rejects.toThrow("zajęty");
  });
});

describe("administracja", () => {
  it("reset hasła ustawia hasło tymczasowe i wylogowuje", async () => {
    const admin = await user("admin", { email: "a@example.com", isAdmin: true });
    const jan = await user("jan");
    const { token } = await users.createSession(jan.id);
    const temp = await users.adminResetPassword(admin.id, jan.id);
    expect(await users.userFromSessionToken(token)).toBeNull();
    const logged = await users.verifyCredentials("jan", temp);
    expect(logged?.mustChangePassword).toBe(true);
    await users.changePassword(jan.id, null, "nowehaslo1");
    expect((await users.verifyCredentials("jan", "nowehaslo1"))?.mustChangePassword).toBe(false);
  });

  it("zwykły użytkownik nie może resetować haseł", async () => {
    const jan = await user("jan");
    const ola = await user("ola");
    await expect(users.adminResetPassword(jan.id, ola.id)).rejects.toThrow("uprawnień");
  });

  it("rola administratora: tylko z emailem i nie samemu sobie", async () => {
    const admin = await user("admin", { email: "a@example.com", isAdmin: true });
    const jan = await user("jan");
    const ola = await user("ola", { email: "ola@example.com" });
    await expect(users.adminSetAdmin(admin.id, jan.id, true)).rejects.toThrow("email");
    await users.adminSetAdmin(admin.id, ola.id, true);
    await expect(users.adminSetAdmin(admin.id, admin.id, false)).rejects.toThrow("własnej");
    await users.adminSetAdmin(ola.id, admin.id, false);
    expect((await db.user.findUniqueOrThrow({ where: { id: admin.id } })).isAdmin).toBe(false);
    await expect(users.updateProfile(ola.id, { displayName: "Ola", email: null, emailNotifications: true })).rejects.toThrow("email");
  });
});

describe("tajemnica prezentu", () => {
  it("obdarowany nie widzi rezerwacji, prezentów spoza listy ani czatu", async () => {
    const { anna, bartek, annaPerson } = await family();
    const wish = await wishes.createWish(anna.id, annaPerson.id, { title: "Książka", priceGrosze: 5000 });
    await claims.reserveWish(bartek.id, wish.id, { type: "SOLO" });
    await wishes.postChatMessage(bartek.id, wish.id, "Kupuję w piątek");
    const offList = await wishes.createOffListGift(bartek.id, annaPerson.id, { title: "Niespodzianka" });

    const annaView = await persons.getPersonPage(anna.id, annaPerson.id);
    expect(annaView.role.isRecipient).toBe(true);
    expect(annaView.wishes.map((w) => w.title)).toEqual(["Książka"]);
    expect(annaView.wishes.every((w) => w.claim === null)).toBe(true);

    const annaWish = await wishes.getWishPage(anna.id, wish.id);
    expect(annaWish.claim).toBeNull();
    expect(annaWish.messages).toEqual([]);
    await expect(wishes.getWishPage(anna.id, offList.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(wishes.postChatMessage(anna.id, wish.id, "hej")).rejects.toBeInstanceOf(NotFoundError);
    await expect(claims.reserveWish(anna.id, wish.id, { type: "SOLO" })).rejects.toBeInstanceOf(NotFoundError);

    const bartekView = await persons.getPersonPage(bartek.id, annaPerson.id);
    expect(bartekView.wishes.map((w) => w.title).sort()).toEqual(["Książka", "Niespodzianka"]);
    expect(bartekView.wishes.find((w) => w.id === wish.id)?.claim?.organizerId).toBe(bartek.id);

    expect(await notificationsOf(anna.id)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ title: expect.stringContaining("Książka") })]),
    );
  });

  it("usunięcie zarezerwowanego życzenia działa jak dla każdego innego i powiadamia rezerwującego", async () => {
    const { anna, bartek, annaPerson } = await family();
    const reserved = await wishes.createWish(anna.id, annaPerson.id, { title: "Rower" });
    const free = await wishes.createWish(anna.id, annaPerson.id, { title: "Skarpety" });
    await claims.reserveWish(bartek.id, reserved.id, { type: "SOLO" });

    await expect(wishes.deleteWish(anna.id, reserved.id)).resolves.toBeUndefined();
    await expect(wishes.deleteWish(anna.id, free.id)).resolves.toBeUndefined();
    const states = await db.wish.findMany({ select: { status: true, obsoleteReason: true } });
    expect(states).toEqual([
      { status: "OBSOLETE", obsoleteReason: "DELETED" },
      { status: "OBSOLETE", obsoleteReason: "DELETED" },
    ]);
    const notes = await notificationsOf(bartek.id);
    expect(notes.some((n) => n.title.includes("Rower") && n.body?.includes("usunięte"))).toBe(true);

    // darczyńca widzi usunięte życzenie, które zarezerwował; wolne usunięte znika
    const view = await persons.getPersonPage(bartek.id, annaPerson.id);
    expect(view.wishes.map((w) => w.title)).toEqual(["Rower"]);
  });

  it("nieaktualne z komentarzem trafia do rezerwujących i uczestników zrzutki", async () => {
    const { anna, bartek, celina, annaPerson } = await family();
    const wish = await wishes.createWish(anna.id, annaPerson.id, { title: "Konsola", priceGrosze: 200000 });
    await claims.reserveWish(bartek.id, wish.id, { type: "GROUP", targetGrosze: 200000, myAmountGrosze: 100000 });
    await claims.contribute(celina.id, wish.id, 50000);
    await wishes.markObsolete(anna.id, wish.id, "RECEIVED", "Dostałam od firmy");
    for (const u of [bartek, celina]) {
      const n = (await notificationsOf(u.id)).at(-1)!;
      expect(n.title).toContain("Konsola");
      expect(n.body).toContain("Dostałam od firmy");
    }
  });
});

describe("dzieci i opiekunowie", () => {
  it("opiekunowie dziecka widzą rezerwacje; osoba spoza widoczności nie widzi dziecka", async () => {
    const { anna, bartek, celina, circle } = await family();
    const zosia = await persons.createPerson(anna.id, { name: "Zosia", circleIds: [], viewerIds: [bartek.id] });
    const wish = await wishes.createWish(anna.id, zosia.id, { title: "Lalka" });

    await expect(persons.getPersonPage(celina.id, zosia.id)).rejects.toBeInstanceOf(NotFoundError);
    await claims.reserveWish(bartek.id, wish.id, { type: "SOLO" });

    const annaView = await persons.getPersonPage(anna.id, zosia.id);
    expect(annaView.role).toMatchObject({ isManager: true, isGiver: true, isRecipient: false });
    expect(annaView.wishes[0].claim?.organizerId).toBe(bartek.id);

    // współopiekun
    await persons.addManager(anna.id, zosia.id, celina.id);
    const celinaView = await persons.getPersonPage(celina.id, zosia.id);
    expect(celinaView.role.isManager).toBe(true);
    await wishes.createWish(celina.id, zosia.id, { title: "Puzzle" });

    // pokazanie w gronie
    const dawid = await user("dawid");
    const inv = await circles.createInvite(anna.id, circle.id);
    await circles.joinCircleWithInvite(dawid.id, inv.token);
    await expect(persons.getPersonPage(dawid.id, zosia.id)).rejects.toBeInstanceOf(NotFoundError);
    await persons.setPersonVisibility(anna.id, zosia.id, [circle.id], [bartek.id]);
    expect((await persons.getPersonPage(dawid.id, zosia.id)).role.isGiver).toBe(true);
  });

  it("nie można dodać obcego jako współopiekuna ani współdzielić osoby 'ja'", async () => {
    const { anna, bartek, annaPerson } = await family();
    const obcy = await user("obcy");
    const zosia = await persons.createPerson(anna.id, { name: "Zosia", circleIds: [], viewerIds: [obcy.id] });
    await expect(persons.addManager(anna.id, zosia.id, obcy.id)).rejects.toThrow("gron");
    await expect(persons.addManager(anna.id, annaPerson.id, bartek.id)).rejects.toThrow();
    expect(await db.personViewer.count({ where: { personId: zosia.id } })).toBe(0);
  });
});

describe("rezerwacje i zrzutki", () => {
  it("rezerwacja jest wyłączna", async () => {
    const { anna, bartek, celina, annaPerson } = await family();
    const wish = await wishes.createWish(anna.id, annaPerson.id, { title: "Gra" });
    await claims.reserveWish(bartek.id, wish.id, { type: "SOLO" });
    await expect(claims.reserveWish(celina.id, wish.id, { type: "SOLO" })).rejects.toThrow("zarezerwował");
    await expect(claims.cancelClaim(celina.id, wish.id)).rejects.toThrow();
    await expect(claims.markPurchased(celina.id, wish.id, true)).rejects.toThrow();
  });

  it("zrzutka: wkłady, rozliczenie, zakup i 'moje zakupy'", async () => {
    const { anna, bartek, celina, annaPerson } = await family();
    const wish = await wishes.createWish(anna.id, annaPerson.id, { title: "Ekspres", priceGrosze: 120000 });
    const solo = await wishes.createWish(anna.id, annaPerson.id, { title: "Kubek", priceGrosze: 4000 });
    await claims.reserveWish(bartek.id, wish.id, { type: "GROUP", targetGrosze: 120000, myAmountGrosze: 60000 });
    await claims.reserveWish(bartek.id, solo.id, { type: "SOLO" });
    await claims.contribute(celina.id, wish.id, 60000);
    expect((await notificationsOf(bartek.id)).at(-1)?.title).toContain("dołącza");

    await expect(claims.setContributionSettled(celina.id, wish.id, celina.id, true)).rejects.toThrow("organizator");
    await claims.setContributionSettled(bartek.id, wish.id, celina.id, true);

    let mine = await claims.listMyPurchases(bartek.id);
    expect(mine.totalPlanned).toBe(64000);
    await claims.markPurchased(bartek.id, wish.id, true);
    expect((await notificationsOf(celina.id)).at(-1)?.title).toContain("kupiony");
    mine = await claims.listMyPurchases(bartek.id);
    expect(mine.totalPlanned).toBe(4000);
    expect(mine.totalPurchased).toBe(60000);

    const celinaMine = await claims.listMyPurchases(celina.id);
    expect(celinaMine.rows).toHaveLength(1);
    expect(celinaMine.totalPurchased).toBe(60000);

    await expect(claims.contribute(celina.id, wish.id, 1000)).rejects.toThrow("kupiony");
  });

  it("prezent spoza listy jest od razu zarezerwowany i można zrobić z niego zrzutkę", async () => {
    const { bartek, celina, annaPerson } = await family();
    const gift = await wishes.createOffListGift(bartek.id, annaPerson.id, { title: "Weekend w górach" });
    await claims.convertToGroup(bartek.id, gift.id, 80000);
    await claims.contribute(celina.id, gift.id, 40000);
    await claims.leaveGroup(celina.id, gift.id);
    const claim = await db.claim.findUniqueOrThrow({ where: { wishId: gift.id }, include: { contributions: true } });
    expect(claim).toMatchObject({ type: "GROUP", targetGrosze: 80000, organizerId: bartek.id });
    expect(claim.contributions).toHaveLength(0);
  });

  it("przypomnienie o niepotwierdzonej rezerwacji po 14 dniach, raz na 14 dni", async () => {
    const { anna, bartek, annaPerson } = await family();
    const wish = await wishes.createWish(anna.id, annaPerson.id, { title: "Zegarek" });
    await claims.reserveWish(bartek.id, wish.id, { type: "SOLO" });
    expect(await claims.sendReservationReminders()).toBe(0);
    const later = new Date(Date.now() + 15 * 24 * 3600 * 1000);
    expect(await claims.sendReservationReminders(undefined, later)).toBe(1);
    expect(await claims.sendReservationReminders(undefined, later)).toBe(0);
    expect((await notificationsOf(bartek.id)).at(-1)?.title).toContain("Zegarek");
    const muchLater = new Date(later.getTime() + 15 * 24 * 3600 * 1000);
    expect(await claims.sendReservationReminders(bartek.id, muchLater)).toBe(1);
  });
});

describe("grona", () => {
  it("unieważnione zaproszenie nie działa; odejście właściciela przekazuje grono", async () => {
    const { anna, bartek, circle } = await family();
    await circles.setCanInvite(anna.id, circle.id, bartek.id, true);
    const inv = await circles.createInvite(bartek.id, circle.id);
    await expect(circles.revokeInvite((await user("xavier")).id, inv.id)).rejects.toBeInstanceOf(NotFoundError);
    await circles.revokeInvite(anna.id, inv.id);
    await expect(circles.joinCircleWithInvite((await user("ewa")).id, inv.token)).rejects.toThrow("nieważne");

    await circles.removeMember(anna.id, circle.id, anna.id);
    const c = await db.circle.findUniqueOrThrow({ where: { id: circle.id } });
    expect(c.ownerId).toBe(bartek.id);
    // lista Anny przestaje być widoczna w gronie
    const annaPerson = await selfPerson(anna.id);
    await expect(persons.getPersonPage(bartek.id, annaPerson.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("tylko właściciel usuwa członków", async () => {
    const { bartek, celina, circle } = await family();
    await expect(circles.removeMember(bartek.id, circle.id, celina.id)).rejects.toThrow("administrator");
  });

  it("zapraszać może administrator i osoby, którym na to pozwolił", async () => {
    const { anna, bartek, celina, circle } = await family();
    await expect(circles.createInvite(bartek.id, circle.id)).rejects.toThrow("uprawnień");
    await expect(circles.setCanInvite(bartek.id, circle.id, celina.id, true)).rejects.toThrow("administrator");

    await circles.setCanInvite(anna.id, circle.id, bartek.id, true);
    const inv = await circles.createInvite(bartek.id, circle.id);
    expect(await circles.findValidInvite(inv.token)).not.toBeNull();

    // odebranie uprawnienia unieważnia linki Bartka
    await circles.setCanInvite(anna.id, circle.id, bartek.id, false);
    expect(await circles.findValidInvite(inv.token)).toBeNull();
    await expect(circles.joinCircleWithInvite((await user("ewa")).id, inv.token)).rejects.toThrow("nieważne");
  });

  it("usunięty członek traci dostęp, jego linki przestają działać i dostaje powiadomienie", async () => {
    const { anna, bartek, circle, annaPerson } = await family();
    await circles.setCanInvite(anna.id, circle.id, bartek.id, true);
    const inv = await circles.createInvite(bartek.id, circle.id);
    await circles.removeMember(anna.id, circle.id, bartek.id);
    await expect(circles.getCirclePage(bartek.id, circle.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(persons.getPersonPage(bartek.id, annaPerson.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await circles.findValidInvite(inv.token)).toBeNull();
    expect((await notificationsOf(bartek.id)).at(-1)?.title).toContain("Usunięto cię z grona");
  });

  it("administrator może przekazać grono innemu członkowi", async () => {
    const { anna, bartek, celina, circle } = await family();
    await circles.transferOwnership(anna.id, circle.id, bartek.id);
    expect((await db.circle.findUniqueOrThrow({ where: { id: circle.id } })).ownerId).toBe(bartek.id);
    await circles.removeMember(bartek.id, circle.id, celina.id);
    await expect(circles.removeMember(anna.id, circle.id, bartek.id)).rejects.toThrow("administrator");
  });
});

describe("hasła", () => {
  async function latestResetToken(userId: string) {
    // token w bazie jest skrótem; do testu tworzymy żądanie i podmieniamy skrót na znany token
    const row = await db.passwordResetToken.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "desc" } });
    const token = users.randomToken();
    await db.passwordResetToken.update({ where: { id: row.id }, data: { id: users.sha256(token) } });
    return token;
  }

  it("logowanie loginem albo emailem", async () => {
    await user("jan", { email: "Jan@Example.com" });
    expect(await users.verifyCredentials("jan@example.com", "haslo1234")).not.toBeNull();
    expect(await users.verifyCredentials("JAN", "haslo1234")).not.toBeNull();
  });

  it("rejestracja przez stronę wymaga emaila", async () => {
    await expect(
      users.registerUser({ login: "ola", displayName: "Ola", password: "haslo1234", requireEmail: true }),
    ).rejects.toThrow("email");
  });

  it("link resetu hasła działa raz, ustawia hasło i wylogowuje", async () => {
    const jan = await user("jan", { email: "jan@example.com" });
    const { token: session } = await users.createSession(jan.id);
    await users.requestPasswordReset("jan@example.com");
    const token = await latestResetToken(jan.id);
    expect((await users.findValidResetToken(token))?.user.login).toBe("jan");

    await expect(users.resetPasswordWithToken(token, "krotkie")).rejects.toThrow("8 znaków");
    await users.resetPasswordWithToken(token, "nowehaslo1");
    expect(await users.verifyCredentials("jan", "nowehaslo1")).not.toBeNull();
    expect(await users.userFromSessionToken(session)).toBeNull();
    await expect(users.resetPasswordWithToken(token, "innehaslo1")).rejects.toThrow("nieważny");
  });

  it("reset hasła: konto bez emaila, nieznany login i limit żądań", async () => {
    const ola = await user("ola");
    await users.requestPasswordReset("ola");
    await users.requestPasswordReset("nie-ma-takiego");
    expect(await db.passwordResetToken.count()).toBe(0);

    const jan = await user("jan", { email: "jan@example.com" });
    for (let i = 0; i < 5; i++) await users.requestPasswordReset("jan");
    expect(await db.passwordResetToken.count({ where: { userId: jan.id } })).toBe(3);
    expect(ola).toBeTruthy();
  });

  it("wygasły link nie działa", async () => {
    const jan = await user("jan", { email: "jan@example.com" });
    await users.requestPasswordReset("jan");
    const token = await latestResetToken(jan.id);
    await db.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await users.findValidResetToken(token)).toBeNull();
  });

  it("zmiana hasła wylogowuje pozostałe sesje", async () => {
    const jan = await user("jan");
    const { token: keep } = await users.createSession(jan.id);
    const { token: other } = await users.createSession(jan.id);
    await users.changePassword(jan.id, "haslo1234", "nowehaslo1");
    await users.deleteOtherSessions(jan.id, keep);
    expect(await users.userFromSessionToken(keep)).not.toBeNull();
    expect(await users.userFromSessionToken(other)).toBeNull();
  });
});

describe("potwierdzanie emaila", () => {
  async function knownToken(userId: string) {
    const row = await db.emailVerificationToken.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "desc" } });
    const token = users.randomToken();
    await db.emailVerificationToken.update({ where: { id: row.id }, data: { id: users.sha256(token) } });
    return token;
  }

  it("niepotwierdzone konto czeka na link; link działa raz i przenosi zaproszenie", async () => {
    const anna = await user("anna");
    const circle = await circles.createCircle(anna.id, "Rodzina");
    const invite = await circles.createInvite(anna.id, circle.id);
    const ola = await users.registerUser({
      login: "ola", displayName: "Ola", password: "haslo1234", email: "ola@example.com", verified: false,
    });
    expect(ola.emailVerifiedAt).toBeNull();
    await users.sendVerificationEmail(ola.id, invite.token);
    const token = await knownToken(ola.id);

    const res = await users.confirmEmail(token);
    expect(res).toEqual({ userId: ola.id, inviteToken: invite.token });
    expect((await db.user.findUniqueOrThrow({ where: { id: ola.id } })).emailVerifiedAt).not.toBeNull();
    await expect(users.confirmEmail(token)).rejects.toThrow("nieważny");
  });

  it("ponowne wysłanie: limit i brak dla potwierdzonych", async () => {
    await user("anna", { email: "anna@example.com" });
    await users.resendVerification("anna");
    expect(await db.emailVerificationToken.count()).toBe(0);
    const ola = await users.registerUser({
      login: "ola", displayName: "Ola", password: "haslo1234", email: "ola@example.com", verified: false,
    });
    for (let i = 0; i < 5; i++) await users.resendVerification("ola@example.com");
    expect(await db.emailVerificationToken.count({ where: { userId: ola.id } })).toBe(3);
  });

  it("stare niepotwierdzone konto zwalnia login i email", async () => {
    const old = await users.registerUser({
      login: "ola", displayName: "Ola", password: "haslo1234", email: "ola@example.com", verified: false,
    });
    await expect(users.registerUser({ login: "ola", displayName: "Ola", password: "haslo1234" })).rejects.toThrow("zajęty");
    await db.user.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } });
    const fresh = await users.registerUser({ login: "ola", displayName: "Ola", password: "haslo1234", email: "ola@example.com" });
    expect(fresh.id).not.toBe(old.id);
  });

  it("reset hasła z maila potwierdza też email", async () => {
    const ola = await users.registerUser({
      login: "ola", displayName: "Ola", password: "haslo1234", email: "ola@example.com", verified: false,
    });
    await users.requestPasswordReset("ola");
    const row = await db.passwordResetToken.findFirstOrThrow({ where: { userId: ola.id } });
    const token = users.randomToken();
    await db.passwordResetToken.update({ where: { id: row.id }, data: { id: users.sha256(token) } });
    await users.resetPasswordWithToken(token, "nowehaslo1");
    expect((await db.user.findUniqueOrThrow({ where: { id: ola.id } })).emailVerifiedAt).not.toBeNull();
  });
});

describe("usuwanie konta", () => {
  it("wymaga hasła i nie pozwala usunąć ostatniego administratora", async () => {
    const admin = await user("admin", { email: "a@example.com", isAdmin: true });
    await expect(account.deleteAccount(admin.id, "zle")).rejects.toThrow("Hasło");
    await expect(account.deleteAccount(admin.id, "haslo1234")).rejects.toThrow("jedynym administratorem");
  });

  it("usuwa listę, przekazuje grono, anuluje zrzutki i zostawia współdzielone dziecko", async () => {
    const { anna, bartek, celina, circle, annaPerson } = await family();
    // dziecko tylko Anny i dziecko współdzielone z Bartkiem
    const solo = await persons.createPerson(anna.id, { name: "Kuba", circleIds: [circle.id], viewerIds: [] });
    const shared = await persons.createPerson(anna.id, { name: "Zosia", circleIds: [circle.id], viewerIds: [] });
    await persons.addManager(anna.id, shared.id, bartek.id);
    const zosiaWish = await wishes.createWish(anna.id, shared.id, { title: "Rower", priority: 2 });
    // Anna prowadzi zrzutkę dla Bartka, Celina się dokłada
    const bartekPerson = await selfPerson(bartek.id);
    const gift = await wishes.createWish(bartek.id, bartekPerson.id, { title: "Zegarek", priority: 2 });
    await claims.reserveWish(anna.id, gift.id, { type: "GROUP", targetGrosze: 50000, myAmountGrosze: 20000 });
    await claims.contribute(celina.id, gift.id, 10000);
    // Celina rezerwuje coś z listy Anny
    const annaWish = await wishes.createWish(anna.id, annaPerson.id, { title: "Książka", priority: 2 });
    await claims.reserveWish(celina.id, annaWish.id, { type: "SOLO", targetGrosze: null, myAmountGrosze: null });

    await account.deleteAccount(anna.id, "haslo1234");

    expect(await db.user.findUnique({ where: { id: anna.id } })).toBeNull();
    expect(await db.person.findUnique({ where: { id: annaPerson.id } })).toBeNull();
    expect(await db.person.findUnique({ where: { id: solo.id } })).toBeNull();
    expect(await db.person.findUnique({ where: { id: shared.id } })).not.toBeNull();
    expect((await db.wish.findUniqueOrThrow({ where: { id: zosiaWish.id } })).createdById).toBe(bartek.id);
    expect((await db.circle.findUniqueOrThrow({ where: { id: circle.id } })).ownerId).toBe(bartek.id);
    expect(await db.claim.findUnique({ where: { wishId: gift.id } })).toBeNull();
    const titles = (await notificationsOf(celina.id)).map((n) => n.title);
    expect(titles).toContain("Zrzutka na „Zegarek” została anulowana");
    expect(titles.some((t) => t.includes("Lista „Anna” została usunięta"))).toBe(true);
  });
});

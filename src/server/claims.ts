import { db } from "./db";
import { AppError, NotFoundError } from "./errors";
import { getWishWithRole } from "./wishes";
import { notify } from "./notifications";
import { formatPrice } from "@/lib/money";

async function giverWish(userId: string, wishId: string) {
  const { wish, role } = await getWishWithRole(userId, wishId);
  if (!role.isGiver) throw new NotFoundError();
  return wish;
}

async function claimFor(wishId: string) {
  const claim = await db.claim.findUnique({ where: { wishId }, include: { contributions: true, wish: { include: { person: true } } } });
  if (!claim) throw new AppError("To życzenie nie jest zarezerwowane.");
  return claim;
}

function validAmount(grosze: number | null, label: string) {
  if (grosze == null || !Number.isFinite(grosze) || grosze <= 0 || grosze > 100_000_000) {
    throw new AppError(`${label}: podaj kwotę, np. 50 lub 49,99.`);
  }
  return grosze;
}

/** Rezerwacja samodzielna albo założenie zrzutki. */
export async function reserveWish(
  userId: string,
  wishId: string,
  input: { type: "SOLO" | "GROUP"; targetGrosze?: number | null; myAmountGrosze?: number | null },
) {
  const wish = await giverWish(userId, wishId);
  if (wish.status !== "ACTIVE") throw new AppError("To życzenie jest nieaktualne.");
  const target = input.type === "GROUP" ? validAmount(input.targetGrosze ?? wish.priceGrosze, "Cena zrzutki") : null;
  const myAmount = input.type === "GROUP" && input.myAmountGrosze ? validAmount(input.myAmountGrosze, "Twój wkład") : null;
  try {
    await db.claim.create({
      data: {
        wishId,
        organizerId: userId,
        type: input.type,
        targetGrosze: target,
        contributions: myAmount ? { create: { userId, amountGrosze: myAmount, settled: true } } : undefined,
      },
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw new AppError("Ktoś właśnie zarezerwował to życzenie.");
    throw err;
  }
}

/** Organizator zamienia rezerwację samodzielną w zrzutkę (np. prezent spoza listy). */
export async function convertToGroup(userId: string, wishId: string, targetGrosze: number | null) {
  await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.organizerId !== userId) throw new AppError("Tylko organizator może to zmienić.");
  if (claim.status !== "RESERVED") throw new AppError("Prezent jest już kupiony.");
  await db.claim.update({
    where: { id: claim.id },
    data: { type: "GROUP", targetGrosze: validAmount(targetGrosze ?? claim.wish.priceGrosze, "Cena zrzutki") },
  });
}

export async function updateGroupTarget(userId: string, wishId: string, targetGrosze: number | null) {
  await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.organizerId !== userId || claim.type !== "GROUP") throw new AppError("Tylko organizator zrzutki może zmienić cenę.");
  await db.claim.update({ where: { id: claim.id }, data: { targetGrosze: validAmount(targetGrosze, "Cena zrzutki") } });
}

/** Dołączenie do zrzutki albo zmiana własnego wkładu. */
export async function contribute(userId: string, wishId: string, amountGrosze: number | null) {
  const wish = await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.type !== "GROUP") throw new AppError("To nie jest zrzutka.");
  if (claim.status !== "RESERVED") throw new AppError("Ten prezent jest już kupiony.");
  const amount = validAmount(amountGrosze, "Wkład");
  const existing = claim.contributions.find((c) => c.userId === userId);
  await db.claimContribution.upsert({
    where: { claimId_userId: { claimId: claim.id, userId } },
    create: { claimId: claim.id, userId, amountGrosze: amount, settled: userId === claim.organizerId },
    update: { amountGrosze: amount },
  });
  const me = await db.user.findUniqueOrThrow({ where: { id: userId } });
  await notify(
    [claim.organizerId],
    {
      title: existing
        ? `${me.displayName} zmienił(a) wkład w zrzutkę „${wish.title}”`
        : `${me.displayName} dołącza do zrzutki „${wish.title}”`,
      body: `Kwota: ${formatPrice(amount)}`,
      link: `/zyczenia/${wishId}`,
    },
    userId,
  );
}

export async function leaveGroup(userId: string, wishId: string) {
  const wish = await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.organizerId === userId) throw new AppError("Organizator nie może wypisać się ze zrzutki — może ją anulować.");
  const deleted = await db.claimContribution.deleteMany({ where: { claimId: claim.id, userId } });
  if (deleted.count === 0) return;
  const me = await db.user.findUniqueOrThrow({ where: { id: userId } });
  await notify([claim.organizerId], { title: `${me.displayName} wypisał(a) się ze zrzutki „${wish.title}”`, link: `/zyczenia/${wishId}` });
}

export async function setContributionSettled(userId: string, wishId: string, contributorId: string, settled: boolean) {
  await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.organizerId !== userId) throw new AppError("Tylko organizator rozlicza zrzutkę.");
  await db.claimContribution.updateMany({ where: { claimId: claim.id, userId: contributorId }, data: { settled } });
}

export async function cancelClaim(userId: string, wishId: string) {
  const wish = await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.organizerId !== userId) throw new AppError("Tylko rezerwujący może anulować rezerwację.");
  await db.claim.delete({ where: { id: claim.id } });
  await notify(
    claim.contributions.map((c) => c.userId),
    { title: `Zrzutka na „${wish.title}” została anulowana`, link: `/zyczenia/${wishId}` },
    userId,
  );
}

export async function markPurchased(userId: string, wishId: string, purchased: boolean) {
  const wish = await giverWish(userId, wishId);
  const claim = await claimFor(wishId);
  if (claim.organizerId !== userId) throw new AppError("Tylko rezerwujący potwierdza zakup.");
  await db.claim.update({
    where: { id: claim.id },
    data: purchased ? { status: "PURCHASED", purchasedAt: new Date() } : { status: "RESERVED", purchasedAt: null },
  });
  if (purchased && claim.type === "GROUP") {
    await notify(
      claim.contributions.map((c) => c.userId),
      { title: `Prezent ze zrzutki „${wish.title}” został kupiony`, link: `/zyczenia/${wishId}` },
      userId,
    );
  }
}

/** Kwota, którą użytkownik wydaje na daną rezerwację. */
export function myShare(
  claim: { type: "SOLO" | "GROUP"; organizerId: string; targetGrosze: number | null; contributions: { userId: string; amountGrosze: number }[] },
  wishPrice: number | null,
  userId: string,
) {
  if (claim.type === "SOLO") return claim.organizerId === userId ? claim.targetGrosze ?? wishPrice : null;
  return claim.contributions.find((c) => c.userId === userId)?.amountGrosze ?? null;
}

/** Widok "Moje zakupy". */
export async function listMyPurchases(userId: string) {
  const claims = await db.claim.findMany({
    where: { OR: [{ organizerId: userId }, { contributions: { some: { userId } } }] },
    include: {
      wish: { include: { person: { select: { id: true, name: true } } } },
      organizer: { select: { displayName: true } },
      contributions: true,
    },
    orderBy: { createdAt: "desc" },
  });
  const rows = claims.map((c) => ({
    claim: c,
    wish: c.wish,
    share: myShare(c, c.wish.priceGrosze, userId),
    isOrganizer: c.organizerId === userId,
  }));
  const sum = (filter: (r: (typeof rows)[number]) => boolean) =>
    rows.filter(filter).reduce((acc, r) => acc + (r.share ?? 0), 0);
  return {
    rows,
    totalPlanned: sum((r) => r.claim.status === "RESERVED" && r.wish.status === "ACTIVE"),
    totalPurchased: sum((r) => r.claim.status === "PURCHASED"),
  };
}

export const REMINDER_DAYS = 14;

/** Przypomnienia o rezerwacjach niepotwierdzonych od 14 dni (opcjonalnie dla jednego użytkownika). */
export async function sendReservationReminders(onlyUserId?: string, now = new Date()) {
  const cutoff = new Date(now.getTime() - REMINDER_DAYS * 24 * 3600 * 1000);
  const claims = await db.claim.findMany({
    where: {
      status: "RESERVED",
      createdAt: { lt: cutoff },
      OR: [{ lastReminderAt: null }, { lastReminderAt: { lt: cutoff } }],
      wish: { status: "ACTIVE" },
      ...(onlyUserId ? { organizerId: onlyUserId } : {}),
    },
    include: { wish: { include: { person: true } } },
  });
  for (const claim of claims) {
    // najpierw oznaczamy, żeby równoległe wywołania nie dublowały przypomnień
    const updated = await db.claim.updateMany({
      where: { id: claim.id, OR: [{ lastReminderAt: null }, { lastReminderAt: { lt: cutoff } }] },
      data: { lastReminderAt: now },
    });
    if (updated.count === 0) continue;
    await notify([claim.organizerId], {
      title: `Czy kupiłeś/aś już „${claim.wish.title}” dla ${claim.wish.person.name}?`,
      body: "Rezerwacja czeka na potwierdzenie zakupu. Potwierdź zakup albo anuluj rezerwację.",
      link: `/zyczenia/${claim.wishId}`,
    });
  }
  return claims.length;
}

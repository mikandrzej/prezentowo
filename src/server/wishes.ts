import { db } from "./db";
import { AppError, NotFoundError } from "./errors";
import { getPersonRole, requireRole } from "./access";
import { notify } from "./notifications";
import type { ObsoleteReason } from "@/generated/prisma/enums";

export type WishInput = {
  title: string;
  description?: string | null;
  url?: string | null;
  imageUrl?: string | null;
  priceGrosze?: number | null;
  priority?: number;
};

export const OBSOLETE_REASON_LABEL: Record<ObsoleteReason, string> = {
  RECEIVED: "już to dostałem/am",
  NOT_WANTED: "już tego nie chcę",
  DELETED: "usunięte z listy",
  OTHER: "inny powód",
};

function cleanUrl(url: string | null | undefined, label: string) {
  const u = (url ?? "").trim();
  if (!u) return null;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
    if (u.length > 2000) throw new Error();
    return parsed.toString();
  } catch {
    throw new AppError(`${label}: podaj pełny adres zaczynający się od http:// lub https://`);
  }
}

function cleanWish(input: WishInput) {
  const title = input.title.trim();
  if (!title || title.length > 200) throw new AppError("Podaj nazwę prezentu (do 200 znaków).");
  const description = (input.description ?? "").trim() || null;
  if (description && description.length > 3000) throw new AppError("Opis jest za długi.");
  const price = input.priceGrosze ?? null;
  if (price != null && (!Number.isFinite(price) || price < 0 || price > 100_000_000)) {
    throw new AppError("Podaj cenę jako liczbę, np. 149,99.");
  }
  const priority = input.priority ?? 2;
  if (![1, 2, 3].includes(priority)) throw new AppError("Nieprawidłowy priorytet.");
  return {
    title,
    description,
    url: cleanUrl(input.url, "Link"),
    imageUrl: cleanUrl(input.imageUrl, "Zdjęcie"),
    priceGrosze: price,
    priority,
  };
}

/** Życzenie dodane przez opiekuna osoby. */
export async function createWish(userId: string, personId: string, input: WishInput) {
  await requireRole(userId, personId, "manage");
  return db.wish.create({ data: { ...cleanWish(input), personId, createdById: userId } });
}

/** Prezent spoza listy: dodaje darczyńca, od razu jest przez niego zarezerwowany. */
export async function createOffListGift(userId: string, personId: string, input: WishInput) {
  await requireRole(userId, personId, "give");
  return db.wish.create({
    data: {
      ...cleanWish(input),
      personId,
      createdById: userId,
      offList: true,
      claim: { create: { organizerId: userId, type: "SOLO" } },
    },
  });
}

/**
 * Pobiera życzenie wraz z rolą. Dla obdarowanego prezent spoza listy "nie istnieje".
 */
export async function getWishWithRole(userId: string, wishId: string) {
  const wish = await db.wish.findUnique({ where: { id: wishId } });
  if (!wish) throw new NotFoundError();
  const role = await getPersonRole(userId, wish.personId);
  if (!role.canView || (wish.offList && !role.isGiver)) throw new NotFoundError();
  return { wish, role };
}

function canEdit(role: Awaited<ReturnType<typeof getPersonRole>>, wish: { offList: boolean; createdById: string }, userId: string) {
  return wish.offList ? role.isGiver && wish.createdById === userId : role.isManager;
}

export async function updateWish(userId: string, wishId: string, input: WishInput) {
  const { wish, role } = await getWishWithRole(userId, wishId);
  if (!canEdit(role, wish, userId)) throw new NotFoundError();
  await db.wish.update({ where: { id: wishId }, data: cleanWish(input) });
}

async function claimParticipants(wishId: string) {
  const claim = await db.claim.findUnique({ where: { wishId }, include: { contributions: true } });
  if (!claim) return [];
  return [claim.organizerId, ...claim.contributions.map((c) => c.userId)];
}

/**
 * Oznacza życzenie jako nieaktualne. Działa identycznie niezależnie od tego, czy ktoś je
 * zarezerwował (tajemnica prezentu). Rezerwujący dostają powiadomienie.
 */
export async function markObsolete(userId: string, wishId: string, reason: ObsoleteReason, comment?: string | null) {
  const { wish, role } = await getWishWithRole(userId, wishId);
  if (!canEdit(role, wish, userId)) throw new NotFoundError();
  if (!(reason in OBSOLETE_REASON_LABEL)) throw new AppError("Wybierz powód.");
  const c = (comment ?? "").trim() || null;
  if (c && c.length > 1000) throw new AppError("Komentarz jest za długi.");
  if (wish.status === "OBSOLETE" && reason !== "DELETED") throw new AppError("To życzenie jest już nieaktualne.");

  await db.wish.update({
    where: { id: wishId },
    data: { status: "OBSOLETE", obsoleteReason: reason, obsoleteComment: c, obsoleteAt: new Date() },
  });

  const person = await db.person.findUniqueOrThrow({ where: { id: wish.personId } });
  await notify(
    await claimParticipants(wishId),
    {
      title: `${person.name}: „${wish.title}” jest nieaktualne`,
      body: `Powód: ${OBSOLETE_REASON_LABEL[reason]}${c ? `. Komentarz: ${c}` : ""}`,
      link: `/zyczenia/${wishId}`,
    },
    userId,
  );
}

/** Usunięcie = oznaczenie jako nieaktualne z powodem "usunięte". */
export function deleteWish(userId: string, wishId: string) {
  return markObsolete(userId, wishId, "DELETED", null);
}

export async function restoreWish(userId: string, wishId: string) {
  const { wish, role } = await getWishWithRole(userId, wishId);
  if (!canEdit(role, wish, userId)) throw new NotFoundError();
  await db.wish.update({
    where: { id: wishId },
    data: { status: "ACTIVE", obsoleteReason: null, obsoleteComment: null, obsoleteAt: null },
  });
}

/** Szczegóły życzenia do strony. Rezerwacja i czat tylko dla darczyńców. */
export async function getWishPage(userId: string, wishId: string) {
  const { wish, role } = await getWishWithRole(userId, wishId);
  const person = await db.person.findUniqueOrThrow({ where: { id: wish.personId } });
  const editable = canEdit(role, wish, userId);
  if (!role.isGiver) {
    return { wish, person, role, editable, claim: null, messages: [] };
  }
  const [claim, messages, createdBy] = await Promise.all([
    db.claim.findUnique({
      where: { wishId },
      include: {
        organizer: { select: { id: true, displayName: true } },
        contributions: { include: { user: { select: { id: true, displayName: true } } }, orderBy: { createdAt: "asc" } },
      },
    }),
    db.chatMessage.findMany({
      where: { wishId },
      include: { author: { select: { id: true, displayName: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.user.findUnique({ where: { id: wish.createdById }, select: { displayName: true } }),
  ]);
  return { wish, person, role, editable, claim, messages, createdBy };
}

export async function postChatMessage(userId: string, wishId: string, body: string) {
  const { wish, role } = await getWishWithRole(userId, wishId);
  if (!role.isGiver) throw new NotFoundError();
  const text = body.trim();
  if (!text) throw new AppError("Wiadomość jest pusta.");
  if (text.length > 2000) throw new AppError("Wiadomość jest za długa.");
  await db.chatMessage.create({ data: { wishId, authorId: userId, body: text } });
  const author = await db.user.findUniqueOrThrow({ where: { id: userId } });
  // powiadamiamy uczestników rezerwacji i wcześniejszych rozmówców
  const previous = await db.chatMessage.findMany({ where: { wishId }, select: { authorId: true }, distinct: ["authorId"] });
  const recipients = [...(await claimParticipants(wishId)), ...previous.map((p) => p.authorId)];
  // nigdy nie powiadamiamy obdarowanego (nie powinien być uczestnikiem, ale dla pewności)
  const person = await db.person.findUniqueOrThrow({ where: { id: wish.personId } });
  await notify(
    recipients.filter((id) => id !== person.linkedUserId),
    { title: `Nowa wiadomość: „${wish.title}” (${person.name})`, body: `${author.displayName}: ${text.slice(0, 200)}`, link: `/zyczenia/${wishId}` },
    userId,
  );
}

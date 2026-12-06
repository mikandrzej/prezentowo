import { db } from "./db";
import { AppError, NotFoundError } from "./errors";
import { areFriends, getPersonRole, requireRole, visiblePersonsWhere } from "./access";

export type PersonCard = {
  clothingSize?: string | null;
  shoeSize?: string | null;
  colors?: string | null;
  interests?: string | null;
  dontBuy?: string | null;
  allergies?: string | null;
  notes?: string | null;
};

const CARD_FIELDS = ["clothingSize", "shoeSize", "colors", "interests", "dontBuy", "allergies", "notes"] as const;

function cleanCard(card: PersonCard) {
  const out: Record<string, string | null> = {};
  for (const f of CARD_FIELDS) {
    const v = (card[f] ?? "").trim();
    if (v.length > 1000) throw new AppError("Za długi tekst w karcie osoby.");
    out[f] = v || null;
  }
  return out;
}

function cleanName(name: string) {
  const n = name.trim();
  if (!n || n.length > 60) throw new AppError("Podaj imię (do 60 znaków).");
  return n;
}

async function userCircleIds(userId: string) {
  const m = await db.circleMember.findMany({ where: { userId }, select: { circleId: true } });
  return m.map((x) => x.circleId);
}

/** Sprawdza, że wskazane grona i znajomi są dozwolone dla użytkownika. */
async function cleanVisibility(userId: string, circleIds: string[], viewerIds: string[]) {
  const mine = await userCircleIds(userId);
  const circles = [...new Set(circleIds)].filter((c) => mine.includes(c));
  const viewers: string[] = [];
  for (const v of new Set(viewerIds)) {
    if (v !== userId && (await areFriends(userId, v))) viewers.push(v);
  }
  return { circles, viewers };
}

export async function createPerson(
  userId: string,
  input: { name: string; card?: PersonCard; circleIds: string[]; viewerIds: string[] },
) {
  const name = cleanName(input.name);
  const { circles, viewers } = await cleanVisibility(userId, input.circleIds, input.viewerIds);
  return db.person.create({
    data: {
      name,
      ...cleanCard(input.card ?? {}),
      managers: { create: { userId } },
      circles: { create: circles.map((circleId) => ({ circleId })) },
      viewers: { create: viewers.map((uid) => ({ userId: uid })) },
    },
  });
}

export async function updatePersonCard(userId: string, personId: string, input: { name?: string; card: PersonCard }) {
  await requireRole(userId, personId, "manage");
  const person = await db.person.findUniqueOrThrow({ where: { id: personId } });
  const data: Record<string, unknown> = cleanCard(input.card);
  // imię osoby "ja" pochodzi z nazwy konta
  if (input.name !== undefined && !person.linkedUserId) data.name = cleanName(input.name);
  await db.person.update({ where: { id: personId }, data });
}

/**
 * Ustawia, komu osoba jest pokazywana. Grona spoza członkostwa użytkownika są zachowywane
 * (mogły zostać dodane przez innego opiekuna).
 */
export async function setPersonVisibility(userId: string, personId: string, circleIds: string[], viewerIds: string[]) {
  await requireRole(userId, personId, "manage");
  const mine = await userCircleIds(userId);
  const { circles, viewers } = await cleanVisibility(userId, circleIds, viewerIds);
  const current = await db.person.findUniqueOrThrow({
    where: { id: personId },
    select: { viewers: { select: { userId: true } } },
  });
  const friendIds = new Set<string>();
  for (const v of current.viewers) if (await areFriends(userId, v.userId)) friendIds.add(v.userId);

  await db.$transaction([
    db.personCircle.deleteMany({ where: { personId, circleId: { in: mine } } }),
    db.personCircle.createMany({ data: circles.map((circleId) => ({ personId, circleId })), skipDuplicates: true }),
    db.personViewer.deleteMany({ where: { personId, userId: { in: [...friendIds] } } }),
    db.personViewer.createMany({ data: viewers.map((uid) => ({ personId, userId: uid })), skipDuplicates: true }),
  ]);
}

export async function addManager(userId: string, personId: string, newManagerId: string) {
  await requireRole(userId, personId, "manage");
  const person = await db.person.findUniqueOrThrow({ where: { id: personId } });
  if (person.linkedUserId) throw new AppError("Własnej listy nie można współdzielić z opiekunem.");
  if (!(await areFriends(userId, newManagerId))) throw new AppError("Możesz dodać tylko osobę z twoich gron.");
  await db.personManager.upsert({
    where: { personId_userId: { personId, userId: newManagerId } },
    create: { personId, userId: newManagerId },
    update: {},
  });
}

export async function removeManager(userId: string, personId: string, managerId: string) {
  await requireRole(userId, personId, "manage");
  const person = await db.person.findUniqueOrThrow({ where: { id: personId }, include: { managers: true } });
  if (person.linkedUserId) throw new AppError("Nie można usunąć opiekuna własnej listy.");
  if (person.managers.length <= 1) throw new AppError("Osoba musi mieć co najmniej jednego opiekuna.");
  await db.personManager.deleteMany({ where: { personId, userId: managerId } });
}

export async function deletePerson(userId: string, personId: string) {
  await requireRole(userId, personId, "manage");
  const person = await db.person.findUniqueOrThrow({ where: { id: personId } });
  if (person.linkedUserId) throw new AppError("Nie można usunąć własnej osoby.");
  await db.person.delete({ where: { id: personId } });
}

/** Osoby widoczne dla użytkownika, z podziałem na "moje" (opiekun) i "znajomi". */
export async function listPersonsForUser(userId: string) {
  const persons = await db.person.findMany({
    where: visiblePersonsWhere(userId),
    include: {
      managers: { include: { user: { select: { displayName: true } } } },
      _count: { select: { wishes: { where: { status: "ACTIVE", offList: false } } } },
    },
    orderBy: { name: "asc" },
  });
  const managed = persons
    .filter((p) => p.managers.some((m) => m.userId === userId))
    .sort((a, b) => (a.linkedUserId === userId ? -1 : b.linkedUserId === userId ? 1 : 0));
  const others = persons.filter((p) => !p.managers.some((m) => m.userId === userId));
  return { managed, others };
}

/** Dane osoby do strony szczegółów. Rezerwacje dołączane są wyłącznie dla darczyńców. */
export async function getPersonPage(userId: string, personId: string) {
  const role = await getPersonRole(userId, personId);
  if (!role.canView) throw new NotFoundError();
  const person = await db.person.findUniqueOrThrow({
    where: { id: personId },
    include: {
      managers: { include: { user: { select: { id: true, displayName: true } } } },
      linkedUser: { select: { displayName: true } },
    },
  });

  if (!role.isGiver) {
    // widok obdarowanego: bez rezerwacji, bez prezentów spoza listy
    const wishes = await db.wish.findMany({
      where: { personId, offList: false },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    });
    return { role, person, wishes: wishes.map((w) => ({ ...w, claim: null })) };
  }

  const wishes = await db.wish.findMany({
    where: {
      personId,
      // usunięte bez rezerwacji nikogo już nie interesują
      NOT: { status: "OBSOLETE", obsoleteReason: "DELETED", claim: null },
    },
    include: {
      createdBy: { select: { id: true, displayName: true } },
      claim: {
        include: {
          organizer: { select: { id: true, displayName: true } },
          contributions: { include: { user: { select: { id: true, displayName: true } } } },
        },
      },
      _count: { select: { chatMessages: true } },
    },
    orderBy: [{ offList: "asc" }, { priority: "desc" }, { createdAt: "asc" }],
  });
  return { role, person, wishes };
}

export async function getPersonSettings(userId: string, personId: string) {
  await requireRole(userId, personId, "manage");
  const person = await db.person.findUniqueOrThrow({
    where: { id: personId },
    include: {
      managers: { include: { user: { select: { id: true, displayName: true, login: true } } } },
      circles: { select: { circleId: true } },
      viewers: { select: { userId: true } },
    },
  });
  return person;
}

import { db } from "./db";
import { NotFoundError } from "./errors";

export type PersonRole = {
  /** może zobaczyć osobę */
  canView: boolean;
  /** opiekun: edytuje kartę i życzenia */
  isManager: boolean;
  /** to konto jest samym obdarowanym: obowiązuje tajemnica prezentu */
  isRecipient: boolean;
  /** widzi rezerwacje, zrzutki, czat i prezenty spoza listy */
  isGiver: boolean;
};

export type PersonAccessFacts = {
  linkedUserId: string | null;
  managerIds: string[];
  viewerIds: string[];
  circleIds: string[];
};

/** Czysta funkcja wyznaczająca rolę użytkownika wobec osoby. */
export function computeRole(facts: PersonAccessFacts, userId: string, userCircleIds: string[]): PersonRole {
  const isRecipient = facts.linkedUserId === userId;
  const isManager = facts.managerIds.includes(userId);
  const inCircle = facts.circleIds.some((c) => userCircleIds.includes(c));
  const canView = isRecipient || isManager || facts.viewerIds.includes(userId) || inCircle;
  return { canView, isManager, isRecipient, isGiver: canView && !isRecipient };
}

export async function getPersonRole(userId: string, personId: string): Promise<PersonRole> {
  const person = await db.person.findUnique({
    where: { id: personId },
    select: {
      linkedUserId: true,
      managers: { select: { userId: true } },
      viewers: { select: { userId: true } },
      circles: { select: { circleId: true } },
    },
  });
  if (!person) return { canView: false, isManager: false, isRecipient: false, isGiver: false };
  const memberships = await db.circleMember.findMany({ where: { userId }, select: { circleId: true } });
  return computeRole(
    {
      linkedUserId: person.linkedUserId,
      managerIds: person.managers.map((m) => m.userId),
      viewerIds: person.viewers.map((v) => v.userId),
      circleIds: person.circles.map((c) => c.circleId),
    },
    userId,
    memberships.map((m) => m.circleId),
  );
}

export async function requireRole(userId: string, personId: string, need: "view" | "manage" | "give") {
  const role = await getPersonRole(userId, personId);
  const ok = need === "view" ? role.canView : need === "manage" ? role.isManager : role.isGiver;
  if (!ok) throw new NotFoundError();
  return role;
}

/** Warunek Prisma: osoby, które użytkownik może zobaczyć. */
export function visiblePersonsWhere(userId: string) {
  return {
    OR: [
      { linkedUserId: userId },
      { managers: { some: { userId } } },
      { viewers: { some: { userId } } },
      { circles: { some: { circle: { members: { some: { userId } } } } } },
    ],
  };
}

/** Znajomi = konta dzielące z użytkownikiem co najmniej jedno grono. */
export async function listFriends(userId: string) {
  return db.user.findMany({
    where: {
      id: { not: userId },
      memberships: { some: { circle: { members: { some: { userId } } } } },
    },
    select: { id: true, displayName: true, login: true },
    orderBy: { displayName: "asc" },
  });
}

export async function areFriends(a: string, b: string) {
  const count = await db.circle.count({
    where: { AND: [{ members: { some: { userId: a } } }, { members: { some: { userId: b } } }] },
  });
  return count > 0;
}

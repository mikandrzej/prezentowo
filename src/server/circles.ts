import { db } from "./db";
import { AppError, NotFoundError } from "./errors";
import { randomToken } from "./users";
import { notify } from "./notifications";

export const INVITE_DAYS = 14;

function cleanName(name: string) {
  const n = name.trim();
  if (!n || n.length > 60) throw new AppError("Podaj nazwę grona (do 60 znaków).");
  return n;
}

async function requireMember(userId: string, circleId: string) {
  const m = await db.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } }, include: { circle: true } });
  if (!m) throw new NotFoundError();
  return m.circle;
}

export async function createCircle(userId: string, name: string) {
  const self = await db.person.findUnique({ where: { linkedUserId: userId } });
  return db.circle.create({
    data: {
      name: cleanName(name),
      ownerId: userId,
      members: { create: { userId } },
      persons: self ? { create: { personId: self.id } } : undefined,
    },
  });
}

export async function renameCircle(userId: string, circleId: string, name: string) {
  const circle = await requireMember(userId, circleId);
  if (circle.ownerId !== userId) throw new AppError("Tylko właściciel może zmienić nazwę.");
  await db.circle.update({ where: { id: circleId }, data: { name: cleanName(name) } });
}

export function listCircles(userId: string) {
  return db.circle.findMany({
    where: { members: { some: { userId } } },
    include: { _count: { select: { members: true } }, owner: { select: { displayName: true } } },
    orderBy: { name: "asc" },
  });
}

export async function getCirclePage(userId: string, circleId: string) {
  await requireMember(userId, circleId);
  return db.circle.findUniqueOrThrow({
    where: { id: circleId },
    include: {
      members: { include: { user: { select: { id: true, displayName: true, login: true } } }, orderBy: { joinedAt: "asc" } },
      persons: { include: { person: { select: { id: true, name: true, linkedUserId: true } } } },
      invites: {
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
        include: { createdBy: { select: { displayName: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

export async function createInvite(userId: string, circleId: string) {
  await requireMember(userId, circleId);
  return db.invite.create({
    data: {
      circleId,
      createdById: userId,
      token: randomToken(18),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 3600 * 1000),
    },
  });
}

export async function revokeInvite(userId: string, inviteId: string) {
  const invite = await db.invite.findUnique({ where: { id: inviteId }, include: { circle: true } });
  if (!invite) throw new NotFoundError();
  await requireMember(userId, invite.circleId);
  if (invite.createdById !== userId && invite.circle.ownerId !== userId) {
    throw new AppError("Zaproszenie może unieważnić jego autor lub właściciel grona.");
  }
  await db.invite.update({ where: { id: inviteId }, data: { revokedAt: new Date() } });
}

/** Zwraca ważne zaproszenie albo null. */
export async function findValidInvite(token: string) {
  const invite = await db.invite.findUnique({
    where: { token },
    include: { circle: { select: { id: true, name: true } }, createdBy: { select: { displayName: true } } },
  });
  if (!invite || invite.revokedAt || invite.expiresAt < new Date()) return null;
  return invite;
}

export async function joinCircleWithInvite(userId: string, token: string) {
  const invite = await findValidInvite(token);
  if (!invite) throw new AppError("Zaproszenie jest nieważne lub wygasło.");
  const circleId = invite.circle.id;
  const existing = await db.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } } });
  if (existing) return circleId;
  const self = await db.person.findUnique({ where: { linkedUserId: userId } });
  await db.$transaction([
    db.circleMember.create({ data: { circleId, userId } }),
    db.invite.update({ where: { id: invite.id }, data: { usesCount: { increment: 1 } } }),
    ...(self
      ? [db.personCircle.upsert({
          where: { personId_circleId: { personId: self.id, circleId } },
          create: { personId: self.id, circleId },
          update: {},
        })]
      : []),
  ]);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const circle = await db.circle.findUniqueOrThrow({ where: { id: circleId } });
  await notify(
    [circle.ownerId, invite.createdById],
    { title: `${user.displayName} dołączył(a) do grona „${circle.name}”`, link: `/grona/${circleId}` },
    userId,
  );
  return circleId;
}

/** Usuwa członka (właściciel) albo opuszcza grono (członek). */
export async function removeMember(userId: string, circleId: string, memberId: string) {
  const circle = await requireMember(userId, circleId);
  if (memberId !== userId && circle.ownerId !== userId) throw new AppError("Tylko właściciel może usuwać członków.");
  if (memberId === circle.ownerId && memberId !== userId) throw new AppError("Nie można usunąć właściciela.");

  await db.$transaction(async (tx) => {
    await tx.circleMember.deleteMany({ where: { circleId, userId: memberId } });
    // osoby zarządzane wyłącznie przez odchodzącego przestają być pokazywane w tym gronie
    const persons = await tx.personCircle.findMany({
      where: { circleId },
      include: { person: { include: { managers: true } } },
    });
    const stillMembers = new Set(
      (await tx.circleMember.findMany({ where: { circleId }, select: { userId: true } })).map((m) => m.userId),
    );
    for (const pc of persons) {
      if (!pc.person.managers.some((m) => stillMembers.has(m.userId))) {
        await tx.personCircle.delete({ where: { personId_circleId: { personId: pc.personId, circleId } } });
      }
    }
    if (memberId === circle.ownerId) {
      const next = await tx.circleMember.findFirst({ where: { circleId }, orderBy: { joinedAt: "asc" } });
      if (next) await tx.circle.update({ where: { id: circleId }, data: { ownerId: next.userId } });
      else await tx.circle.delete({ where: { id: circleId } });
    }
  });
}

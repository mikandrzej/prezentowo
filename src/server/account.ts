import bcrypt from "bcryptjs";
import { db } from "./db";
import { AppError } from "./errors";
import { notify } from "./notifications";
import { removeMember } from "./circles";

/** Co zniknie razem z kontem — do pokazania przed potwierdzeniem. */
export async function deletionSummary(userId: string) {
  const [soleChildren, ownedCircles, activeClaims] = await Promise.all([
    db.person.findMany({
      where: { linkedUserId: null, managers: { some: { userId }, every: { userId } } },
      select: { name: true },
    }),
    db.circle.findMany({ where: { ownerId: userId }, select: { name: true } }),
    db.claim.count({ where: { organizerId: userId } }),
  ]);
  return { soleChildren: soleChildren.map((p) => p.name), ownedCircles: ownedCircles.map((c) => c.name), activeClaims };
}

/**
 * Trwale usuwa konto: własną listę życzeń, osoby zarządzane tylko przez to konto, rezerwacje i zrzutki
 * (uczestnicy dostają powiadomienie), członkostwa w gronach (administrację przejmuje najdłużej obecny członek).
 */
export async function deleteAccount(userId: string, password: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!password || !(await bcrypt.compare(password, user.passwordHash))) throw new AppError("Hasło jest nieprawidłowe.");
  if (user.isAdmin && (await db.user.count({ where: { isAdmin: true } })) === 1) {
    throw new AppError("Jesteś jedynym administratorem aplikacji. Najpierw nadaj tę rolę komuś innemu w panelu Administracja.");
  }

  // zrzutki prowadzone przez to konto przepadają — uczestnicy muszą o tym wiedzieć
  const claims = await db.claim.findMany({
    where: { organizerId: userId },
    include: { wish: { select: { id: true, title: true } }, contributions: { select: { userId: true } } },
  });
  for (const c of claims) {
    if (c.contributions.length === 0) continue;
    await notify(
      c.contributions.map((x) => x.userId),
      {
        title: `Zrzutka na „${c.wish.title}” została anulowana`,
        body: `${user.displayName} usunął/usunęła konto.`,
        link: `/zyczenia/${c.wish.id}`,
      },
      userId,
    );
  }

  // darczyńcy, którzy coś zarezerwowali dla znikających osób, dostają informację
  const personsWhere = {
    OR: [{ linkedUserId: userId }, { linkedUserId: null, managers: { some: { userId }, every: { userId } } }],
  };
  const othersClaims = await db.claim.findMany({
    where: { organizerId: { not: userId }, wish: { person: personsWhere } },
    include: { wish: { select: { title: true, person: { select: { name: true } } } }, contributions: { select: { userId: true } } },
  });
  for (const c of othersClaims) {
    await notify([c.organizerId, ...c.contributions.map((x) => x.userId)], {
      title: `Lista „${c.wish.person.name}” została usunięta`,
      body: `Twoja rezerwacja „${c.wish.title}” przestała istnieć.`,
      link: "/zakupy",
    }, userId);
  }

  // opuszczenie gron (przekazanie administracji, ukrycie list w gronach)
  const memberships = await db.circleMember.findMany({ where: { userId }, select: { circleId: true } });
  for (const m of memberships) await removeMember(userId, m.circleId, userId);

  await db.$transaction(async (tx) => {
    // osoby (np. dzieci), którymi opiekuje się tylko to konto, oraz własna osoba „ja”
    await tx.person.deleteMany({ where: personsWhere });
    // prezenty spoza listy dodane przez to konto nie mają już nikogo, kto je kupi
    await tx.wish.deleteMany({ where: { createdById: userId, offList: true } });
    // życzenia dodane dla współdzielonych osób przechodzą na innego opiekuna
    const remaining = await tx.wish.findMany({
      where: { createdById: userId },
      select: { id: true, person: { select: { managers: { select: { userId: true } } } } },
    });
    for (const w of remaining) {
      const other = w.person.managers.find((m) => m.userId !== userId);
      if (other) await tx.wish.update({ where: { id: w.id }, data: { createdById: other.userId } });
      else await tx.wish.delete({ where: { id: w.id } });
    }
    await tx.user.delete({ where: { id: userId } });
  });
}

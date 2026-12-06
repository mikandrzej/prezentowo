import { db } from "./db";
import { appUrl, sendMail } from "./mail";

export type NotificationInput = { title: string; body?: string | null; link?: string | null };

/** Tworzy powiadomienia w aplikacji (i maile, jeśli użytkownik je włączył). */
export async function notify(userIds: Iterable<string>, n: NotificationInput, exceptUserId?: string) {
  const ids = [...new Set(userIds)].filter((id) => id !== exceptUserId);
  if (ids.length === 0) return;
  await db.notification.createMany({
    data: ids.map((userId) => ({ userId, title: n.title, body: n.body ?? null, link: n.link ?? null })),
  });
  const withEmail = await db.user.findMany({
    where: { id: { in: ids }, email: { not: null }, emailNotifications: true },
    select: { email: true },
  });
  await Promise.all(
    withEmail.map((u) =>
      sendMail(
        u.email!,
        `Prezentowo: ${n.title}`,
        [n.title, n.body ?? "", n.link ? appUrl(n.link) : ""].filter(Boolean).join("\n\n"),
      ),
    ),
  );
}

export function listNotifications(userId: string) {
  return db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 100 });
}

export function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function markAllRead(userId: string) {
  await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}

export async function markRead(userId: string, id: string) {
  await db.notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } });
}

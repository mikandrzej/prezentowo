import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/session";
import { listNotifications } from "@/server/notifications";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { Empty } from "@/components/ui";
import { markAllReadAction, openNotificationAction } from "../actions";

export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await listNotifications(user.id);
  const unread = items.some((n) => !n.readAt);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1>Powiadomienia</h1>
        {unread && <ActionButton action={markAllReadAction} hidden={{}}>Oznacz wszystkie jako przeczytane</ActionButton>}
      </div>
      {!user.email && (
        <p className="text-sm text-stone-500">Podaj email w ustawieniach konta, jeśli chcesz dostawać powiadomienia także mailem.</p>
      )}
      {items.length === 0 ? (
        <Empty>Brak powiadomień.</Empty>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id}>
              <ActionForm action={openNotificationAction} hidden={{ id: n.id, link: n.link ?? "" }}>
                <button type="submit" className={`card block w-full text-left hover:border-rose-300 ${n.readAt ? "opacity-70" : "border-rose-200"}`}>
                  <p className="font-medium">{!n.readAt && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-rose-600" />}{n.title}</p>
                  {n.body && <p className="text-sm text-stone-600">{n.body}</p>}
                  <p className="mt-1 text-xs text-stone-400">{formatDateTime(n.createdAt, "medium")}</p>
                </button>
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

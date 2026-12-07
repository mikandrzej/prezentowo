import { formatDate } from "@/lib/format";
import { notFound } from "next/navigation";
import { ActionButton, ActionForm, Submit } from "@/components/ActionForm";
import { requireUser } from "@/server/session";
import { adminListUsers } from "@/server/users";
import { adminResetPasswordAction, adminSetAdminAction, adminVerifyEmailAction } from "../actions";

export default async function AdminPage() {
  const me = await requireUser();
  if (!me.isAdmin) notFound();
  const users = await adminListUsers(me.id);
  return (
    <div className="space-y-4">
      <h1>Administracja</h1>
      <p className="text-sm text-stone-600">
        Reset hasła ustawia hasło tymczasowe (pokazane tylko raz) i wylogowuje użytkownika. Po zalogowaniu musi on ustawić własne hasło.
        Rolę administratora można nadać tylko kontu z adresem email. Konto „niepotwierdzone” nie kliknęło jeszcze linku z maila
        i nie może się zalogować — możesz je potwierdzić ręcznie.
      </p>
      <div className="space-y-3">
        {users.map((u) => (
          <div key={u.id} className="card flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-medium">
                {u.displayName} <span className="text-sm text-stone-500">@{u.login}</span>
                {u.isAdmin && <span className="badge ml-2 bg-amber-100 text-amber-800">administrator</span>}
                {u.mustChangePassword && <span className="badge ml-2 bg-stone-100 text-stone-600">hasło tymczasowe</span>}
                {!u.emailVerifiedAt && <span className="badge ml-2 bg-rose-100 text-rose-700">niepotwierdzone</span>}
              </p>
              <p className="text-sm text-stone-500">{u.email ?? "bez emaila"} · od {formatDate(u.createdAt)}</p>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              {!u.emailVerifiedAt && (
                <ActionButton action={adminVerifyEmailAction} hidden={{ userId: u.id }}>Potwierdź konto</ActionButton>
              )}
              {u.id !== me.id && (
                <ActionForm action={adminResetPasswordAction} hidden={{ userId: u.id }} className="max-w-xs">
                  <Submit className="btn-secondary">Resetuj hasło</Submit>
                </ActionForm>
              )}
              {u.id !== me.id && (u.isAdmin || u.email) && (
                <ActionButton action={adminSetAdminAction} hidden={{ userId: u.id, isAdmin: u.isAdmin ? "false" : "true" }}>
                  {u.isAdmin ? "Odbierz administratora" : "Nadaj administratora"}
                </ActionButton>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

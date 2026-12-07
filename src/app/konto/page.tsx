import { ActionForm, Submit } from "@/components/ActionForm";
import { PasswordForm } from "@/components/PasswordForm";
import { requireUser } from "@/server/session";
import { deletionSummary } from "@/server/account";
import { DeleteAccount } from "@/components/DeleteAccount";
import { updateProfileAction } from "../actions";

export default async function AccountPage() {
  const user = await requireUser();
  const summary = await deletionSummary(user.id);
  return (
    <div className="space-y-8">
      <h1>Moje konto</h1>
      <section className="space-y-3">
        <h2>Dane</h2>
        <ActionForm action={updateProfileAction} className="card max-w-md space-y-4">
          <p className="text-sm text-stone-600">Login: <strong>{user.login}</strong>{user.isAdmin && " · administrator"}</p>
          <div>
            <label className="label" htmlFor="displayName">Imię / wyświetlana nazwa</label>
            <input id="displayName" name="displayName" className="input" defaultValue={user.displayName} required maxLength={60} />
          </div>
          <div>
            <label className="label" htmlFor="email">Email {user.isAdmin ? "(wymagany dla administratora)" : "(potrzebny do resetu hasła)"}</label>
            <input id="email" name="email" type="email" className="input" defaultValue={user.email ?? ""} required={user.isAdmin} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="emailNotifications" defaultChecked={user.emailNotifications} />
            Wysyłaj powiadomienia także na email
          </label>
          <Submit>Zapisz</Submit>
        </ActionForm>
      </section>
      <section id="haslo" className="max-w-md space-y-3">
        <h2>Zmiana hasła</h2>
        <p className="text-sm text-stone-600">Po zmianie hasła pozostałe urządzenia zostaną wylogowane.</p>
        <PasswordForm needsCurrent />
      </section>
      <section id="usun" className="max-w-md space-y-3">
        <h2>Usunięcie konta</h2>
        <DeleteAccount summary={summary} />
      </section>
    </div>
  );
}

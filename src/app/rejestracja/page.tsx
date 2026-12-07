import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/ActionForm";
import { currentUser } from "@/server/session";
import { findValidInvite } from "@/server/circles";
import { openRegistration } from "@/server/config";
import { registerAction } from "../actions";

export default async function RegisterPage(props: PageProps<"/rejestracja">) {
  const sp = await props.searchParams;
  const inviteToken = typeof sp.invite === "string" ? sp.invite : "";
  if (await currentUser()) redirect(inviteToken ? `/zaproszenie/${inviteToken}` : "/");
  const invite = inviteToken ? await findValidInvite(inviteToken) : null;
  const open = openRegistration();

  if (!invite && !open) {
    return (
      <div className="mx-auto max-w-sm card">
        <h1 className="mb-2">Rejestracja</h1>
        <p className="text-sm">
          Konto można założyć tylko z linku zaproszenia od kogoś, kto już korzysta z Prezentowo.
          {inviteToken && " To zaproszenie jest nieważne lub wygasło."}
        </p>
        <p className="mt-4 text-sm"><Link className="link" href="/logowanie">Mam już konto</Link></p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2">Załóż konto</h1>
      {invite && (
        <p className="mb-4 text-sm text-stone-600">
          {invite.createdBy.displayName} zaprasza cię do grona <strong>{invite.circle.name}</strong>.
        </p>
      )}
      {!invite && (
        <p className="mb-4 text-sm text-stone-600">
          Po założeniu konta stworzysz własne grono i zaprosisz do niego bliskich — albo dołączysz do grona z zaproszenia od kogoś innego.
        </p>
      )}
      <ActionForm action={registerAction} hidden={{ invite: inviteToken }} className="card space-y-4">
        <div>
          <label className="label" htmlFor="displayName">Imię (tak zobaczą cię inni)</label>
          <input id="displayName" name="displayName" className="input" required maxLength={60} />
        </div>
        <div>
          <label className="label" htmlFor="login">Login</label>
          <input id="login" name="login" className="input" autoComplete="username" autoCapitalize="none" required pattern="[a-zA-Z0-9._\-]{3,32}" title="3–32 znaki: litery, cyfry, kropka, myślnik, podkreślnik" />
        </div>
        <div>
          <label className="label" htmlFor="password">Hasło (min. 8 znaków)</label>
          <input id="password" name="password" type="password" className="input" autoComplete="new-password" required minLength={8} />
        </div>
        <div>
          <label className="label" htmlFor="password2">Powtórz hasło</label>
          <input id="password2" name="password2" type="password" className="input" autoComplete="new-password" required minLength={8} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email (do resetu hasła i powiadomień)</label>
          <input id="email" name="email" type="email" className="input" autoComplete="email" required />
        </div>
        <Submit>Załóż konto</Submit>
      </ActionForm>
      <p className="mt-4 text-sm text-stone-600">
        Masz już konto?{" "}
        <Link className="link" href={`/logowanie${inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : ""}`}>Zaloguj się</Link>
        {invite && " — po zalogowaniu dołączysz do grona."}
      </p>
    </div>
  );
}

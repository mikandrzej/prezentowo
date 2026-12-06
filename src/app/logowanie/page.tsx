import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/ActionForm";
import { currentUser } from "@/server/session";
import { loginAction } from "../actions";

export default async function LoginPage(props: PageProps<"/logowanie">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  if (await currentUser()) redirect(invite ? `/zaproszenie/${invite}` : next);
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6">Zaloguj się</h1>
      <ActionForm action={loginAction} hidden={{ next, invite }} className="card space-y-4">
        <div>
          <label className="label" htmlFor="login">Login</label>
          <input id="login" name="login" className="input" autoComplete="username" autoCapitalize="none" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Hasło</label>
          <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
        </div>
        <Submit>Zaloguj</Submit>
      </ActionForm>
      <p className="mt-4 text-sm text-stone-600">
        Nie pamiętasz hasła? Poproś administratora o hasło tymczasowe.
        {invite && (
          <>
            {" "}Nie masz konta? <Link className="link" href={`/rejestracja?invite=${encodeURIComponent(invite)}`}>Załóż konto</Link>
          </>
        )}
        {!invite && process.env.OPEN_REGISTRATION === "true" && (
          <>
            {" "}Nie masz konta? <Link className="link" href="/rejestracja">Załóż konto</Link>
          </>
        )}
      </p>
    </div>
  );
}

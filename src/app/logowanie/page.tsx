import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/ActionForm";
import { currentUser } from "@/server/session";
import { openRegistration } from "@/server/config";
import { loginAction } from "../actions";

export default async function LoginPage(props: PageProps<"/logowanie">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  if (await currentUser()) redirect(invite ? `/zaproszenie/${invite}` : next);
  const canRegister = invite || openRegistration();
  const deleted = sp.usunieto === "1";
  const registerHref = `/rejestracja${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`;

  return (
    <div className="mx-auto grid max-w-3xl gap-8 md:grid-cols-2 md:items-start">
      {deleted && (
        <p className="msg-ok md:col-span-2" role="status">Konto zostało usunięte. Dziękujemy za korzystanie z Prezentowo.</p>
      )}
      <section className="space-y-3">
        <h1>Listy prezentów dla rodziny i znajomych</h1>
        <p className="text-sm text-stone-600">
          Załóż konto, stwórz grono (np. „Rodzina”) i zaproś do niego bliskich. Każdy prowadzi swoją listę życzeń,
          a reszta po cichu rezerwuje prezenty i umawia się na zrzutki. Obdarowany nigdy nie wie, co dostanie.
        </p>
        {canRegister && (
          <Link href={registerHref} className="btn inline-block">Załóż konto</Link>
        )}
        {!canRegister && (
          <p className="text-sm text-stone-500">Konto założysz z linku zaproszenia od kogoś, kto już korzysta z Prezentowo.</p>
        )}
      </section>
      <section>
        <h2 className="mb-3">Zaloguj się</h2>
        <ActionForm action={loginAction} hidden={{ next, invite }} className="card space-y-4">
          <div>
            <label className="label" htmlFor="login">Login lub email</label>
            <input id="login" name="login" className="input" autoComplete="username" autoCapitalize="none" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Hasło</label>
            <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
          </div>
          <Submit>Zaloguj</Submit>
          <p className="text-sm">
            <Link className="link" href="/nie-pamietam-hasla">Nie pamiętam hasła</Link>
            {" · "}
            <Link className="link" href="/potwierdz-email">Nie dostałem/am maila z potwierdzeniem</Link>
          </p>
        </ActionForm>
      </section>
    </div>
  );
}

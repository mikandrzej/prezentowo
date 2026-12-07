import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { forgotPasswordAction } from "../actions";

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2">Nie pamiętam hasła</h1>
      <p className="mb-4 text-sm text-stone-600">
        Podaj login albo email konta. Wyślemy link, pod którym ustawisz nowe hasło. Link działa przez godzinę i tylko raz.
      </p>
      <ActionForm action={forgotPasswordAction} className="card space-y-4" resetOnSuccess>
        <div>
          <label className="label" htmlFor="identifier">Login lub email</label>
          <input id="identifier" name="identifier" className="input" autoComplete="username" autoCapitalize="none" required />
        </div>
        <Submit>Wyślij link</Submit>
      </ActionForm>
      <p className="mt-4 text-sm text-stone-600">
        Konto bez adresu email? Poproś administratora o hasło tymczasowe.{" "}
        <Link className="link" href="/logowanie">Wróć do logowania</Link>
      </p>
    </div>
  );
}

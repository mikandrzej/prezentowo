import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { findValidResetToken } from "@/server/users";
import { resetPasswordAction } from "../../actions";

export default async function ResetPasswordPage(props: PageProps<"/reset-hasla/[token]">) {
  const { token } = await props.params;
  const reset = await findValidResetToken(token);

  if (!reset) {
    return (
      <div className="mx-auto max-w-sm card space-y-3">
        <h1>Link nieważny</h1>
        <p className="text-sm">Ten link wygasł albo został już użyty.</p>
        <Link className="btn inline-block" href="/nie-pamietam-hasla">Wyślij nowy link</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2">Ustaw nowe hasło</h1>
      <p className="mb-4 text-sm text-stone-600">
        Konto: <strong>{reset.user.login}</strong>. Po zmianie hasła wszystkie urządzenia zostaną wylogowane.
      </p>
      <ActionForm action={resetPasswordAction} hidden={{ token }} className="card space-y-4">
        <div>
          <label className="label" htmlFor="password">Nowe hasło (min. 8 znaków)</label>
          <input id="password" name="password" type="password" className="input" autoComplete="new-password" required minLength={8} />
        </div>
        <div>
          <label className="label" htmlFor="password2">Powtórz nowe hasło</label>
          <input id="password2" name="password2" type="password" className="input" autoComplete="new-password" required minLength={8} />
        </div>
        <Submit>Zapisz hasło i zaloguj</Submit>
      </ActionForm>
    </div>
  );
}

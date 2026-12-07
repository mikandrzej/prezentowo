import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { findValidVerificationToken } from "@/server/users";
import { confirmEmailAction } from "../../actions";

// Potwierdzenie wymaga kliknięcia przycisku: programy pocztowe, które same otwierają linki, nie zużyją go.
export default async function ConfirmEmailPage(props: PageProps<"/potwierdz-email/[token]">) {
  const { token } = await props.params;
  const row = await findValidVerificationToken(token);

  if (!row) {
    return (
      <div className="mx-auto max-w-sm card space-y-3">
        <h1>Link nieważny</h1>
        <p className="text-sm">Ten link wygasł albo został już użyty. Jeśli konto jest już potwierdzone, po prostu się zaloguj.</p>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href="/logowanie">Zaloguj się</Link>
          <Link className="btn-secondary" href="/potwierdz-email">Wyślij nowy link</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm card space-y-4">
      <h1>Potwierdź konto</h1>
      <p className="text-sm text-stone-600">
        Konto <strong>{row.user.login}</strong> ({row.user.email}). Kliknij, aby potwierdzić adres email i się zalogować.
      </p>
      <ActionForm action={confirmEmailAction} hidden={{ token }}>
        <Submit>Potwierdzam</Submit>
      </ActionForm>
    </div>
  );
}

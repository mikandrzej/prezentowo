import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { resendVerificationAction } from "../actions";

export default async function VerifyEmailInfoPage(props: PageProps<"/potwierdz-email">) {
  const sp = await props.searchParams;
  const sentTo = typeof sp.wyslano === "string" ? sp.wyslano : "";
  return (
    <div className="mx-auto max-w-sm space-y-4">
      {sentTo ? (
        <div className="card space-y-2">
          <h1>Sprawdź skrzynkę 📬</h1>
          <p className="text-sm text-stone-600">
            Wysłaliśmy link potwierdzający na <strong>{sentTo}</strong>. Kliknij go, żeby aktywować konto.
            Link działa 48 godzin. Jeśli maila nie ma, zajrzyj do spamu.
          </p>
        </div>
      ) : (
        <h1>Potwierdzenie konta</h1>
      )}
      <ActionForm action={resendVerificationAction} className="card space-y-4" resetOnSuccess>
        <p className="text-sm text-stone-600">Mail nie dotarł? Wyślemy nowy link.</p>
        <div>
          <label className="label" htmlFor="identifier">Login lub email</label>
          <input id="identifier" name="identifier" className="input" autoCapitalize="none" required defaultValue={sentTo} />
        </div>
        <Submit className="btn-secondary">Wyślij link ponownie</Submit>
      </ActionForm>
      <p className="text-sm"><Link className="link" href="/logowanie">Wróć do logowania</Link></p>
    </div>
  );
}

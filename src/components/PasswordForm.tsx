import { ActionForm, Submit } from "./ActionForm";
import { changePasswordAction } from "@/app/actions";

export function PasswordForm({ needsCurrent }: { needsCurrent: boolean }) {
  return (
    <ActionForm action={changePasswordAction} className="card space-y-4" resetOnSuccess>
      {needsCurrent && (
        <div>
          <label className="label" htmlFor="current">Obecne hasło</label>
          <input id="current" name="current" type="password" className="input" autoComplete="current-password" required />
        </div>
      )}
      <div>
        <label className="label" htmlFor="password">Nowe hasło (min. 8 znaków)</label>
        <input id="password" name="password" type="password" className="input" autoComplete="new-password" required minLength={8} />
      </div>
      <div>
        <label className="label" htmlFor="password2">Powtórz nowe hasło</label>
        <input id="password2" name="password2" type="password" className="input" autoComplete="new-password" required minLength={8} />
      </div>
      <Submit>Zmień hasło</Submit>
    </ActionForm>
  );
}

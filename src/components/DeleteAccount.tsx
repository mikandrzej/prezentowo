import { ActionForm, Submit } from "./ActionForm";
import { deleteAccountAction } from "@/app/actions";

export function DeleteAccount({
  summary,
}: {
  summary: { soleChildren: string[]; ownedCircles: string[]; activeClaims: number };
}) {
  return (
    <details className="card border-rose-200">
      <summary className="cursor-pointer text-sm font-medium text-rose-700">Usuń konto…</summary>
      <div className="mt-3 space-y-3 text-sm">
        <p>Usunięcie konta jest nieodwracalne. Zniknie:</p>
        <ul className="list-disc space-y-1 pl-5 text-stone-700">
          <li>twoja lista życzeń i karta,</li>
          {summary.soleChildren.length > 0 && (
            <li>listy osób, którymi opiekujesz się tylko ty: <strong>{summary.soleChildren.join(", ")}</strong>,</li>
          )}
          {summary.activeClaims > 0 && (
            <li>twoje rezerwacje i zrzutki ({summary.activeClaims}) — uczestnicy zrzutek dostaną powiadomienie,</li>
          )}
          <li>twoje wiadomości na czatach i powiadomienia.</li>
        </ul>
        {summary.ownedCircles.length > 0 && (
          <p className="text-stone-700">
            Administrujesz gronami: <strong>{summary.ownedCircles.join(", ")}</strong>. Administrację przejmie najdłużej obecny
            członek, a grono bez innych członków zostanie usunięte.
          </p>
        )}
        <ActionForm action={deleteAccountAction} className="space-y-3">
          <div>
            <label className="label" htmlFor="delete-password">Hasło</label>
            <input id="delete-password" name="password" type="password" className="input" autoComplete="current-password" required />
          </div>
          <div>
            <label className="label" htmlFor="delete-confirm">Wpisz USUŃ, aby potwierdzić</label>
            <input id="delete-confirm" name="confirm" className="input" autoComplete="off" required />
          </div>
          <Submit className="btn-danger">Usuń konto na zawsze</Submit>
        </ActionForm>
      </div>
    </details>
  );
}

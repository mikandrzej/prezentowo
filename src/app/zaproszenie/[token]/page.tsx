import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { currentUser } from "@/server/session";
import { findValidInvite } from "@/server/circles";
import { db } from "@/server/db";
import { joinCircleAction } from "../../actions";

export default async function InvitePage(props: PageProps<"/zaproszenie/[token]">) {
  const { token } = await props.params;
  const invite = await findValidInvite(token);
  const user = await currentUser();

  if (!invite) {
    return (
      <div className="mx-auto max-w-md card">
        <h1 className="mb-2">Zaproszenie nieważne</h1>
        <p className="text-sm">Ten link wygasł albo został unieważniony. Poproś o nowe zaproszenie.</p>
      </div>
    );
  }

  const member = user
    ? await db.circleMember.findUnique({ where: { circleId_userId: { circleId: invite.circle.id, userId: user.id } } })
    : null;

  return (
    <div className="mx-auto max-w-md card space-y-4">
      <h1>Zaproszenie do grona „{invite.circle.name}”</h1>
      <p className="text-sm text-stone-600">
        {invite.createdBy.displayName} zaprasza cię do wspólnego grona w Prezentowo — miejsca, gdzie
        dzielicie się listami życzeń i po cichu ustalacie, kto co kupuje.
      </p>
      {user ? (
        member ? (
          <p className="text-sm">
            Już należysz do tego grona. <Link className="link" href={`/grona/${invite.circle.id}`}>Przejdź do grona</Link>
          </p>
        ) : (
          <ActionForm action={joinCircleAction} hidden={{ token }}>
            <p className="mb-3 text-sm">Zalogowano jako <strong>{user.displayName}</strong>.</p>
            <Submit>Dołącz do grona</Submit>
          </ActionForm>
        )
      ) : (
        <div className="flex flex-wrap gap-3">
          <Link className="btn" href={`/rejestracja?invite=${encodeURIComponent(token)}`}>Załóż konto</Link>
          <Link className="btn-secondary" href={`/logowanie?invite=${encodeURIComponent(token)}`}>Mam już konto — zaloguj</Link>
        </div>
      )}
    </div>
  );
}

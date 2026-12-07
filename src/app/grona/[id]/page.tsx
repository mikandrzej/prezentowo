import { formatDate } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, ActionForm, ConfirmButton, Submit } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { requireUser } from "@/server/session";
import { getCirclePage, memberCanInvite } from "@/server/circles";
import { NotFoundError } from "@/server/errors";
import { appUrl } from "@/server/mail";
import {
  createInviteAction,
  removeMemberAction,
  renameCircleAction,
  revokeInviteAction,
  setCanInviteAction,
  transferOwnershipAction,
} from "../../actions";

export default async function CirclePage(props: PageProps<"/grona/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  const circle = await getCirclePage(user.id, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const isOwner = circle.ownerId === user.id;
  const me = circle.members.find((m) => m.userId === user.id)!;
  const canInvite = memberCanInvite(circle, me);

  return (
    <div className="space-y-8">
      <div>
        <Link href="/grona" className="link text-sm">← Grona</Link>
        <h1 className="mt-1">{circle.name}</h1>
      </div>

      {canInvite ? (
      <section className="space-y-3">
        <h2>Zaproś do grona</h2>
        <p className="text-sm text-stone-600">
          Wyślij link (SMS, komunikator). Osoba bez konta założy je, a osoba z kontem dołączy po zalogowaniu. Link działa 14 dni.
        </p>
        <div className="space-y-2">
          {circle.invites.map((inv) => {
            const url = appUrl(`/zaproszenie/${inv.token}`);
            return (
              <div key={inv.id} className="card flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-stone-100 px-2 py-1 text-xs">{url}</code>
                <CopyButton text={url} />
                {(inv.createdById === user.id || isOwner) && (
                  <ActionButton action={revokeInviteAction} hidden={{ inviteId: inv.id }}>Unieważnij</ActionButton>
                )}
                <p className="w-full text-xs text-stone-500">
                  od {inv.createdBy.displayName} · ważny do {formatDate(inv.expiresAt)} · użyty {inv.usesCount}×
                </p>
              </div>
            );
          })}
        </div>
        <ActionButton action={createInviteAction} hidden={{ circleId: circle.id }} className="btn">
          Utwórz link zaproszenia
        </ActionButton>
      </section>
      ) : (
        <p className="text-sm text-stone-500">
          Zapraszać do tego grona może administrator ({circle.members.find((m) => m.userId === circle.ownerId)?.user.displayName})
          i osoby, którym na to pozwolono.
        </p>
      )}

      <section className="space-y-3">
        <h2>Członkowie</h2>
        {isOwner && (
          <p className="text-sm text-stone-600">
            Jako administrator decydujesz, kto może zapraszać kolejne osoby. Odebranie uprawnienia unieważnia linki, które ta osoba już utworzyła.
          </p>
        )}
        <ul className="card divide-y divide-stone-100">
          {circle.members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                {m.user.displayName} <span className="text-stone-400">@{m.user.login}</span>
                {m.userId === circle.ownerId ? (
                  <span className="badge ml-2 bg-rose-100 text-rose-700">administrator</span>
                ) : (
                  m.canInvite && <span className="badge ml-2 bg-stone-100 text-stone-600">może zapraszać</span>
                )}
              </span>
              {isOwner && m.userId !== user.id && (
                <span className="flex flex-wrap items-start gap-2">
                  <ActionButton
                    action={setCanInviteAction}
                    hidden={{ circleId: circle.id, userId: m.userId, canInvite: m.canInvite ? "false" : "true" }}
                  >
                    {m.canInvite ? "Odbierz zapraszanie" : "Pozwól zapraszać"}
                  </ActionButton>
                  <ConfirmButton
                    action={transferOwnershipAction}
                    hidden={{ circleId: circle.id, userId: m.userId }}
                    label="Przekaż administrację"
                    question={`Przekazać rolę administratora grona ${m.user.displayName}? Stracisz możliwość zarządzania członkami.`}
                    confirmLabel="Przekaż"
                  />
                  <ConfirmButton
                    action={removeMemberAction}
                    hidden={{ circleId: circle.id, userId: m.userId }}
                    label="Usuń z grona"
                    question={`Usunąć ${m.user.displayName} z grona? Przestanie widzieć listy z tego grona, a jego linki zaproszeń przestaną działać.`}
                    confirmLabel="Usuń"
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2>Listy widoczne w gronie</h2>
        <ul className="flex flex-wrap gap-2">
          {circle.persons.map((p) => (
            <li key={p.personId}>
              <Link href={`/osoby/${p.personId}`} className="btn-secondary">{p.person.name}</Link>
            </li>
          ))}
        </ul>
        <p className="text-xs text-stone-500">To, kto widzi daną osobę, ustawia jej opiekun w „Karta i ustawienia”.</p>
      </section>

      <section className="space-y-3">
        <h2>Ustawienia</h2>
        {isOwner && (
          <ActionForm action={renameCircleAction} hidden={{ circleId: circle.id }} className="flex max-w-md flex-wrap items-end gap-2">
            <div className="flex-1">
              <label className="label" htmlFor="name">Nazwa grona</label>
              <input id="name" name="name" className="input" defaultValue={circle.name} required maxLength={60} />
            </div>
            <Submit className="btn-secondary">Zmień nazwę</Submit>
          </ActionForm>
        )}
        <ConfirmButton
          action={removeMemberAction}
          hidden={{ circleId: circle.id, userId: user.id }}
          label="Opuść grono"
          question={
            isOwner
              ? "Opuścić grono? Administratorem zostanie najdłużej obecny członek (jeśli nikogo nie ma, grono zostanie usunięte)."
              : "Opuścić grono? Przestaniesz widzieć listy z tego grona."
          }
          confirmLabel="Opuść"
        />
      </section>
    </div>
  );
}

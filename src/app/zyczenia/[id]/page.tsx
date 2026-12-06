import { formatDate, formatDateTime } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getWishPage, OBSOLETE_REASON_LABEL } from "@/server/wishes";
import { NotFoundError } from "@/server/errors";
import { ActionButton, ActionForm, ConfirmButton, Submit } from "@/components/ActionForm";
import { Price, Stars, Thumb, hostname } from "@/components/ui";
import { formatPrice, priceInputValue } from "@/lib/money";
import {
  cancelClaimAction,
  contributeAction,
  convertToGroupAction,
  deleteWishAction,
  leaveGroupAction,
  markObsoleteAction,
  postChatAction,
  purchasedAction,
  reserveAction,
  restoreWishAction,
  settleAction,
  updateTargetAction,
} from "../../actions";

type Data = Awaited<ReturnType<typeof getWishPage>>;

export default async function WishPage(props: PageProps<"/zyczenia/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  const data = await getWishPage(user.id, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const { wish, person, role, editable } = data;

  return (
    <div className="space-y-6">
      <Link href={`/osoby/${person.id}`} className="link text-sm">← {role.isRecipient ? "Moja lista" : person.name}</Link>

      <div className="card flex flex-col gap-4 sm:flex-row">
        {wish.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={wish.imageUrl} alt="" className="h-40 w-40 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" />
        ) : (
          <Thumb src={null} />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1>{wish.title}</h1>
            <Price grosze={wish.priceGrosze} />
          </div>
          <p className="text-sm text-stone-500">
            <Stars priority={wish.priority} /> · dla: {person.name}
            {wish.offList && data.role.isGiver && "createdBy" in data && data.createdBy && (
              <> · prezent spoza listy, dodał(a) {data.createdBy.displayName}</>
            )}
          </p>
          {wish.url && (
            <p>
              <a href={wish.url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                Zobacz w sklepie ({hostname(wish.url)}) ↗
              </a>
            </p>
          )}
          {wish.description && <p className="whitespace-pre-line text-sm">{wish.description}</p>}
          {wish.status === "OBSOLETE" && (
            <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm">
              <strong>Nieaktualne</strong>: {OBSOLETE_REASON_LABEL[wish.obsoleteReason ?? "OTHER"]}
              {wish.obsoleteComment && <> — „{wish.obsoleteComment}”</>}
            </p>
          )}
        </div>
      </div>

      {editable && <EditorPanel wishId={wish.id} status={wish.status} />}
      {role.isGiver && <ClaimPanel data={data} userId={user.id} />}
      {role.isGiver && <Chat data={data} userId={user.id} />}
    </div>
  );
}

function EditorPanel({ wishId, status }: { wishId: string; status: string }) {
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap gap-2">
        <Link href={`/zyczenia/${wishId}/edytuj`} className="btn-secondary">Edytuj</Link>
        {status === "OBSOLETE" && (
          <ActionButton action={restoreWishAction} hidden={{ wishId }}>Przywróć jako aktualne</ActionButton>
        )}
        <ConfirmButton
          action={deleteWishAction}
          hidden={{ wishId }}
          label="Usuń"
          question="Usunąć życzenie z listy?"
          confirmLabel="Usuń"
        />
      </div>
      {status === "ACTIVE" && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-rose-700">Oznacz jako nieaktualne…</summary>
          <ActionForm action={markObsoleteAction} hidden={{ wishId }} className="mt-3 space-y-3">
            <div>
              <label className="label" htmlFor="reason">Powód</label>
              <select id="reason" name="reason" className="input" defaultValue="RECEIVED">
                <option value="RECEIVED">Już to dostałem/am</option>
                <option value="NOT_WANTED">Już tego nie chcę</option>
                <option value="OTHER">Inny powód</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="comment">Komentarz (opcjonalnie)</label>
              <textarea id="comment" name="comment" rows={2} className="input" maxLength={1000} placeholder="np. kupiłem sobie sam w promocji" />
            </div>
            <Submit className="btn-secondary">Oznacz jako nieaktualne</Submit>
          </ActionForm>
        </details>
      )}
    </section>
  );
}

function ClaimPanel({ data, userId }: { data: Data; userId: string }) {
  const { wish, claim } = data;
  if (!claim) {
    if (wish.status !== "ACTIVE") return null;
    return (
      <section className="card space-y-4">
        <h2>Chcesz to kupić?</h2>
        <ActionForm action={reserveAction} hidden={{ wishId: wish.id, type: "SOLO" }}>
          <Submit>Rezerwuję — kupię sam/a</Submit>
        </ActionForm>
        <details>
          <summary className="cursor-pointer text-sm font-medium text-rose-700">…albo załóż zrzutkę</summary>
          <ActionForm action={reserveAction} hidden={{ wishId: wish.id, type: "GROUP" }} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="target">Cena prezentu (zł)</label>
                <input id="target" name="target" inputMode="decimal" className="input" required defaultValue={priceInputValue(wish.priceGrosze)} />
              </div>
              <div>
                <label className="label" htmlFor="myAmount">Mój wkład (zł, opcjonalnie)</label>
                <input id="myAmount" name="myAmount" inputMode="decimal" className="input" />
              </div>
            </div>
            <p className="text-xs text-stone-500">Zostaniesz organizatorem: kupujesz prezent, a inni dokładają się i oddają ci pieniądze.</p>
            <Submit className="btn-secondary">Załóż zrzutkę</Submit>
          </ActionForm>
        </details>
      </section>
    );
  }

  const isOrganizer = claim.organizerId === userId;
  const purchased = claim.status === "PURCHASED";
  const obsoleteNote = wish.status === "OBSOLETE" && (
    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
      To życzenie jest już nieaktualne. {isOrganizer && !purchased && "Rozważ anulowanie rezerwacji."}
    </p>
  );

  if (claim.type === "SOLO") {
    return (
      <section className="card space-y-3">
        <h2>{purchased ? "Kupione" : "Zarezerwowane"}</h2>
        {obsoleteNote}
        <p className="text-sm">
          {isOrganizer
            ? purchased ? "Kupiłeś/aś ten prezent" : "Planujesz kupić ten prezent"
            : `${claim.organizer.displayName} ${purchased ? "kupił(a)" : "planuje kupić"} ten prezent`}
          {claim.purchasedAt && ` (potwierdzono ${formatDate(claim.purchasedAt)})`}.
        </p>
        {isOrganizer && (
          <div className="flex flex-wrap gap-2">
            <ActionButton action={purchasedAction} hidden={{ wishId: wish.id, purchased: purchased ? "false" : "true" }} className={purchased ? "btn-secondary" : "btn"}>
              {purchased ? "Cofnij potwierdzenie zakupu" : "Potwierdzam: kupione ✓"}
            </ActionButton>
            {!purchased && (
              <ConfirmButton action={cancelClaimAction} hidden={{ wishId: wish.id }} label="Anuluj rezerwację" question="Zwolnić rezerwację? Prezent znów będzie wolny." />
            )}
          </div>
        )}
        {isOrganizer && !purchased && (
          <details>
            <summary className="cursor-pointer text-sm font-medium text-rose-700">Zamień w zrzutkę…</summary>
            <ActionForm action={convertToGroupAction} hidden={{ wishId: wish.id }} className="mt-3 flex flex-wrap items-end gap-2">
              <div>
                <label className="label" htmlFor="target">Cena prezentu (zł)</label>
                <input id="target" name="target" inputMode="decimal" className="input" required defaultValue={priceInputValue(wish.priceGrosze)} />
              </div>
              <Submit className="btn-secondary">Zamień w zrzutkę</Submit>
            </ActionForm>
          </details>
        )}
      </section>
    );
  }

  const raised = claim.contributions.reduce((a, c) => a + c.amountGrosze, 0);
  const missing = Math.max(0, (claim.targetGrosze ?? 0) - raised);
  const myContribution = claim.contributions.find((c) => c.userId === userId);

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2>Zrzutka {purchased && "— kupione ✓"}</h2>
        <p className="text-sm">organizator: <strong>{isOrganizer ? "ty" : claim.organizer.displayName}</strong></p>
      </div>
      {obsoleteNote}
      <div>
        <div className="mb-1 flex justify-between text-sm">
          <span>Zebrano {formatPrice(raised)} z {formatPrice(claim.targetGrosze)}</span>
          {missing > 0 && <span className="text-stone-500">brakuje {formatPrice(missing)}</span>}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-stone-100">
          <div className="h-full bg-violet-500" style={{ width: `${Math.min(100, claim.targetGrosze ? (raised / claim.targetGrosze) * 100 : 0)}%` }} />
        </div>
      </div>

      <ul className="divide-y divide-stone-100 text-sm">
        {claim.contributions.map((c) => (
          <li key={c.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {c.user.displayName}{c.userId === userId && " (ty)"}: <strong>{formatPrice(c.amountGrosze)}</strong>
              {c.userId !== claim.organizerId && (
                <span className={`badge ml-2 ${c.settled ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                  {c.settled ? "oddane" : "do oddania"}
                </span>
              )}
            </span>
            {isOrganizer && c.userId !== claim.organizerId && (
              <ActionButton action={settleAction} hidden={{ wishId: wish.id, userId: c.userId, settled: c.settled ? "false" : "true" }}>
                {c.settled ? "Cofnij „oddane”" : "Oznacz jako oddane"}
              </ActionButton>
            )}
          </li>
        ))}
        {claim.contributions.length === 0 && <li className="py-2 text-stone-500">Nikt jeszcze nie wpisał wkładu.</li>}
      </ul>

      {!purchased && (
        <ActionForm action={contributeAction} hidden={{ wishId: wish.id }} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="amount">{myContribution ? "Zmień mój wkład (zł)" : "Dołączam z kwotą (zł)"}</label>
            <input id="amount" name="amount" inputMode="decimal" className="input" required defaultValue={myContribution ? priceInputValue(myContribution.amountGrosze) : ""} />
          </div>
          <Submit className="btn">{myContribution ? "Zapisz" : "Dołącz do zrzutki"}</Submit>
        </ActionForm>
      )}

      <div className="flex flex-wrap gap-2">
        {myContribution && !isOrganizer && !purchased && (
          <ActionButton action={leaveGroupAction} hidden={{ wishId: wish.id }}>Wypisz mnie ze zrzutki</ActionButton>
        )}
        {isOrganizer && (
          <ActionButton action={purchasedAction} hidden={{ wishId: wish.id, purchased: purchased ? "false" : "true" }} className={purchased ? "btn-secondary" : "btn"}>
            {purchased ? "Cofnij potwierdzenie zakupu" : "Potwierdzam: kupione ✓"}
          </ActionButton>
        )}
        {isOrganizer && !purchased && (
          <ConfirmButton action={cancelClaimAction} hidden={{ wishId: wish.id }} label="Anuluj zrzutkę" question="Anulować zrzutkę? Uczestnicy dostaną powiadomienie." />
        )}
      </div>
      {isOrganizer && !purchased && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-rose-700">Zmień cenę zrzutki…</summary>
          <ActionForm action={updateTargetAction} hidden={{ wishId: wish.id }} className="mt-3 flex flex-wrap items-end gap-2">
            <div>
              <label className="label" htmlFor="target2">Cena (zł)</label>
              <input id="target2" name="target" inputMode="decimal" className="input" required defaultValue={priceInputValue(claim.targetGrosze)} />
            </div>
            <Submit className="btn-secondary">Zapisz</Submit>
          </ActionForm>
        </details>
      )}
    </section>
  );
}

function Chat({ data, userId }: { data: Data; userId: string }) {
  return (
    <section className="card space-y-3">
      <h2>Czat darczyńców</h2>
      <p className="text-xs text-stone-500">
        Widzą go tylko darczyńcy{data.person.linkedUserId ? ` — ${data.person.name} go nie widzi` : ""}.
      </p>
      <ul className="space-y-2">
        {data.messages.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.authorId === userId ? "ml-auto bg-rose-50" : "bg-stone-100"}`}>
            <p className="text-xs text-stone-500">
              {m.author.displayName} · {formatDateTime(m.createdAt)}
            </p>
            <p className="whitespace-pre-line">{m.body}</p>
          </li>
        ))}
        {data.messages.length === 0 && <li className="text-sm text-stone-500">Brak wiadomości. Ustalcie tu szczegóły, np. kto kupuje.</li>}
      </ul>
      <ActionForm action={postChatAction} hidden={{ wishId: data.wish.id }} className="flex gap-2" resetOnSuccess>
        <input name="body" className="input" placeholder="Napisz wiadomość…" required maxLength={2000} autoComplete="off" />
        <Submit className="btn">Wyślij</Submit>
      </ActionForm>
    </section>
  );
}

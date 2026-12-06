import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getPersonPage } from "@/server/persons";
import { NotFoundError } from "@/server/errors";
import { OBSOLETE_REASON_LABEL } from "@/server/wishes";
import { Empty, Price, Stars, Thumb, hostname } from "@/components/ui";
import { formatPrice } from "@/lib/money";

type PageData = Awaited<ReturnType<typeof getPersonPage>>;
type WishRow = PageData["wishes"][number];

const CARD_LABELS: [string, string][] = [
  ["clothingSize", "Rozmiar ubrań"],
  ["shoeSize", "Rozmiar buta"],
  ["colors", "Ulubione kolory"],
  ["interests", "Zainteresowania"],
  ["dontBuy", "Czego NIE kupować"],
  ["allergies", "Alergie"],
  ["notes", "Uwagi"],
];

export default async function PersonPage(props: PageProps<"/osoby/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  const data = await getPersonPage(user.id, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const { role, person, wishes } = data;
  const isSelf = role.isRecipient;

  const listWishes = wishes.filter((w) => !w.offList && w.status === "ACTIVE");
  const offList = wishes.filter((w) => w.offList && w.status === "ACTIVE");
  const obsolete = wishes.filter((w) => w.status === "OBSOLETE" && (role.isGiver || w.obsoleteReason !== "DELETED"));
  const card = CARD_LABELS.filter(([k]) => (person as unknown as Record<string, string | null>)[k]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>{isSelf ? "Moja lista życzeń" : person.name}</h1>
          {!person.linkedUserId && (
            <p className="text-sm text-stone-500">Opiekunowie: {person.managers.map((m) => m.user.displayName).join(", ")}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {role.isManager && <Link href={`/osoby/${person.id}/nowe-zyczenie`} className="btn">+ Dodaj życzenie</Link>}
          {role.isManager && <Link href={`/osoby/${person.id}/ustawienia`} className="btn-secondary">Karta i ustawienia</Link>}
          {role.isGiver && (
            <Link href={`/osoby/${person.id}/nowe-zyczenie?spoza=1`} className="btn-secondary">+ Prezent spoza listy</Link>
          )}
        </div>
      </div>

      {isSelf && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          Nie zobaczysz, czy ktoś zamierza kupić ci prezent — niespodzianka pozostaje niespodzianką. 🤫
          Jeśli coś już dostałeś/aś albo przestałeś/aś tego chcieć, oznacz życzenie jako nieaktualne.
        </p>
      )}

      {card.length > 0 && (
        <section className="card">
          <h2 className="mb-2">Karta {isSelf ? "" : person.name}</h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {card.map(([k, label]) => (
              <div key={k}>
                <dt className="text-stone-500">{label}</dt>
                <dd className="whitespace-pre-line">{(person as unknown as Record<string, string>)[k]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="space-y-3">
        <h2>Lista życzeń</h2>
        {listWishes.length === 0 ? (
          <Empty>{role.isManager ? "Lista jest pusta. Dodaj pierwsze życzenie!" : "Lista jest jeszcze pusta."}</Empty>
        ) : (
          <div className="space-y-3">
            {listWishes.map((w) => <WishItem key={w.id} wish={w} showClaims={role.isGiver} userId={user.id} />)}
          </div>
        )}
      </section>

      {role.isGiver && (
        <section className="space-y-3">
          <h2>Prezenty spoza listy</h2>
          <p className="text-sm text-stone-500">Pomysły darczyńców. {person.linkedUserId ? `${person.name} ich nie widzi.` : ""}</p>
          {offList.length === 0 ? (
            <Empty>Brak. Kupujesz coś, czego nie ma na liście? Dodaj to, żeby inni wiedzieli.</Empty>
          ) : (
            <div className="space-y-3">
              {offList.map((w) => <WishItem key={w.id} wish={w} showClaims userId={user.id} />)}
            </div>
          )}
        </section>
      )}

      {obsolete.length > 0 && (
        <details className="space-y-3">
          <summary className="cursor-pointer text-sm font-medium text-stone-600">Nieaktualne ({obsolete.length})</summary>
          <div className="mt-3 space-y-3 opacity-80">
            {obsolete.map((w) => <WishItem key={w.id} wish={w} showClaims={role.isGiver} userId={user.id} />)}
          </div>
        </details>
      )}
    </div>
  );
}

function WishItem({ wish, showClaims, userId }: { wish: WishRow; showClaims: boolean; userId: string }) {
  const claim = showClaims && "claim" in wish ? wish.claim : null;
  const raised = claim?.contributions.reduce((a, c) => a + c.amountGrosze, 0) ?? 0;
  const mine = claim && (claim.organizerId === userId || claim.contributions.some((c) => c.userId === userId));
  return (
    <Link href={`/zyczenia/${wish.id}`} className="card flex gap-3 hover:border-rose-300">
      <Thumb src={wish.imageUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="font-medium">{wish.title}</p>
          <Price grosze={wish.priceGrosze} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-stone-500">
          <Stars priority={wish.priority} />
          {wish.url && <span>{hostname(wish.url)}</span>}
          {"createdBy" in wish && wish.offList && wish.createdBy && <span>dodał(a): {wish.createdBy.displayName}</span>}
          {showClaims && "_count" in wish && wish._count.chatMessages > 0 && <span>💬 {wish._count.chatMessages}</span>}
        </div>
        <div className="mt-1 flex flex-wrap gap-2">
          {wish.status === "OBSOLETE" && (
            <span className="badge bg-stone-200 text-stone-700">
              nieaktualne: {OBSOLETE_REASON_LABEL[wish.obsoleteReason ?? "OTHER"]}
              {wish.obsoleteComment && ` — „${wish.obsoleteComment}”`}
            </span>
          )}
          {showClaims && !claim && wish.status === "ACTIVE" && <span className="badge bg-emerald-100 text-emerald-800">wolne</span>}
          {claim && claim.type === "SOLO" && (
            <span className={`badge ${mine ? "bg-sky-100 text-sky-800" : "bg-stone-100 text-stone-700"}`}>
              {claim.status === "PURCHASED" ? "kupione" : "zarezerwowane"}: {mine ? "ty" : claim.organizer.displayName}
            </span>
          )}
          {claim && claim.type === "GROUP" && (
            <span className={`badge ${mine ? "bg-sky-100 text-sky-800" : "bg-violet-100 text-violet-800"}`}>
              {claim.status === "PURCHASED" ? "kupione (zrzutka)" : "zrzutka"}: {formatPrice(raised)} z {formatPrice(claim.targetGrosze)}
              {mine && " · bierzesz udział"}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getPersonRole } from "@/server/access";
import { db } from "@/server/db";
import { WishForm } from "@/components/WishForm";

export default async function NewWishPage(props: PageProps<"/osoby/[id]/nowe-zyczenie">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const user = await requireUser();
  const role = await getPersonRole(user.id, id);
  const offList = sp.spoza === "1";
  if (offList ? !role.isGiver : !role.isManager) notFound();
  const person = await db.person.findUniqueOrThrow({ where: { id } });
  return (
    <div className="max-w-xl space-y-4">
      <Link href={`/osoby/${id}`} className="link text-sm">← {role.isRecipient ? "Moja lista" : person.name}</Link>
      <h1>{offList ? `Prezent spoza listy dla: ${person.name}` : "Nowe życzenie"}</h1>
      {offList && (
        <p className="text-sm text-stone-600">
          Prezent zobaczą inni darczyńcy{person.linkedUserId ? `, ale nie ${person.name}` : ""}. Zostanie od razu zarezerwowany przez ciebie — później możesz zamienić go w zrzutkę.
        </p>
      )}
      <div className="card">
        <WishForm personId={id} offList={offList} />
      </div>
    </div>
  );
}

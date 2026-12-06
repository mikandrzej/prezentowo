import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getWishPage } from "@/server/wishes";
import { NotFoundError } from "@/server/errors";
import { WishForm } from "@/components/WishForm";

export default async function EditWishPage(props: PageProps<"/zyczenia/[id]/edytuj">) {
  const { id } = await props.params;
  const user = await requireUser();
  const data = await getWishPage(user.id, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  if (!data.editable) notFound();
  return (
    <div className="max-w-xl space-y-4">
      <Link href={`/zyczenia/${id}`} className="link text-sm">← {data.wish.title}</Link>
      <h1>Edytuj życzenie</h1>
      <div className="card">
        <WishForm personId={data.person.id} initial={data.wish} />
      </div>
    </div>
  );
}

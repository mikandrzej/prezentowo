import Link from "next/link";
import { requireUser } from "@/server/session";
import { listMyPurchases } from "@/server/claims";
import { Empty } from "@/components/ui";
import { formatPrice } from "@/lib/money";

export default async function PurchasesPage() {
  const user = await requireUser();
  const { rows, totalPlanned, totalPurchased } = await listMyPurchases(user.id);
  return (
    <div className="space-y-6">
      <h1>Moje zakupy</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card">
          <p className="text-sm text-stone-500">Do kupienia</p>
          <p className="text-2xl font-semibold">{formatPrice(totalPlanned) || "0 zł"}</p>
        </div>
        <div className="card">
          <p className="text-sm text-stone-500">Kupione</p>
          <p className="text-2xl font-semibold">{formatPrice(totalPurchased) || "0 zł"}</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty>Nic jeszcze nie zarezerwowano. Wybierz prezent z listy bliskiej osoby.</Empty>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Prezent</th>
                <th className="px-4 py-2 font-medium">Dla</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-right font-medium">Moja kwota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map(({ claim, wish, share, isOrganizer }) => {
                const myContribution = claim.contributions.find((c) => c.userId === user.id);
                return (
                  <tr key={claim.id}>
                    <td className="px-4 py-2">
                      <Link href={`/zyczenia/${wish.id}`} className="link">{wish.title}</Link>
                      {wish.status === "OBSOLETE" && <span className="badge ml-2 bg-amber-100 text-amber-800">nieaktualne!</span>}
                    </td>
                    <td className="px-4 py-2">{wish.person.name}</td>
                    <td className="px-4 py-2">
                      {claim.status === "PURCHASED" ? "kupione ✓" : "do kupienia"}
                      {claim.type === "GROUP" && (
                        <span className="text-stone-500">
                          {" "}· zrzutka{isOrganizer ? " (organizujesz)" : `, org. ${claim.organizer.displayName}`}
                          {!isOrganizer && myContribution && (myContribution.settled ? ", oddane" : ", do oddania")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">{share != null ? formatPrice(share) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-stone-500">
        Przy rezerwacji samodzielnej liczona jest cena życzenia, przy zrzutce — twój wkład. Rezerwacje niepotwierdzone przez 14 dni dostają przypomnienie.
      </p>
    </div>
  );
}

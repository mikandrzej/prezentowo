import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Empty } from "@/components/ui";
import { requireUser } from "@/server/session";
import { listCircles } from "@/server/circles";
import { createCircleAction } from "../actions";

export default async function CirclesPage(props: PageProps<"/grona">) {
  const sp = await props.searchParams;
  const user = await requireUser();
  const circles = await listCircles(user.id);
  return (
    <div className="space-y-6">
      {sp.witaj && (
        <div className="card border-rose-200 bg-rose-50 text-sm">
          <p className="font-medium">Witaj w Prezentowo, {user.displayName}! 🎁</p>
          <p className="mt-1 text-stone-700">
            Załóż grono poniżej — zostaniesz jego administratorem i zaprosisz do niego bliskich linkiem.
            Możesz też poczekać na zaproszenie od kogoś, kto już ma swoje grono.
          </p>
        </div>
      )}
      <h1>Grona</h1>
      <p className="text-sm text-stone-600">
        Grono to grupa osób, które widzą nawzajem swoje listy (np. „Rodzina”, „Przyjaciele”). Do grona zaprasza się linkiem.
        Kto zakłada grono, zostaje jego administratorem: zaprasza, decyduje, kto jeszcze może zapraszać, i może usuwać członków.
      </p>
      {circles.length === 0 ? (
        <Empty>Nie należysz jeszcze do żadnego grona. Załóż własne albo poczekaj na link zaproszenia.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {circles.map((c) => (
            <Link key={c.id} href={`/grona/${c.id}`} className="card hover:border-rose-300">
              <p className="font-medium">{c.name}</p>
              <p className="text-sm text-stone-500">
                {c._count.members} {c._count.members === 1 ? "osoba" : c._count.members % 10 >= 2 && c._count.members % 10 <= 4 && (c._count.members % 100 < 12 || c._count.members % 100 > 14) ? "osoby" : "osób"} · administrator: {c.ownerId === user.id ? "ty" : c.owner.displayName}
              </p>
            </Link>
          ))}
        </div>
      )}
      <ActionForm action={createCircleAction} className="card flex max-w-md flex-wrap items-end gap-2">
        <div className="flex-1">
          <label className="label" htmlFor="name">Nowe grono</label>
          <input id="name" name="name" className="input" placeholder="np. Rodzina" required maxLength={60} />
        </div>
        <Submit>Utwórz</Submit>
      </ActionForm>
    </div>
  );
}

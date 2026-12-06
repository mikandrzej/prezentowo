import Link from "next/link";
import { requireUser } from "@/server/session";
import { listPersonsForUser } from "@/server/persons";
import { listCircles } from "@/server/circles";
import { sendReservationReminders } from "@/server/claims";
import { Empty } from "@/components/ui";

export default async function HomePage() {
  const user = await requireUser();
  // przypomnienia o niepotwierdzonych rezerwacjach (dodatkowo do crona)
  await sendReservationReminders(user.id);
  const [{ managed, others }, circles] = await Promise.all([listPersonsForUser(user.id), listCircles(user.id)]);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h1>Moje listy</h1>
          <Link href="/osoby/nowa" className="btn-secondary">+ Dodaj osobę</Link>
        </div>
        <p className="text-sm text-stone-600">Twoja lista życzeń i osoby, którymi się opiekujesz (np. dzieci).</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {managed.map((p) => (
            <Link key={p.id} href={`/osoby/${p.id}`} className="card hover:border-rose-300">
              <p className="font-medium">{p.linkedUserId === user.id ? `${p.name} (ja)` : p.name}</p>
              <p className="text-sm text-stone-500">
                {p._count.wishes} {plural(p._count.wishes)}
                {p.linkedUserId !== user.id && p.managers.length > 1 &&
                  ` · opiekunowie: ${p.managers.map((m) => m.user.displayName).join(", ")}`}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2>Dla kogo prezent?</h2>
        {circles.length === 0 ? (
          <Empty>
            Nie należysz jeszcze do żadnego grona. <Link className="link" href="/grona">Załóż grono</Link> i zaproś bliskich linkiem.
          </Empty>
        ) : others.length === 0 ? (
          <Empty>Nikt z twoich gron nie udostępnił jeszcze listy.</Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {others.map((p) => (
              <Link key={p.id} href={`/osoby/${p.id}`} className="card hover:border-rose-300">
                <p className="font-medium">{p.name}</p>
                <p className="text-sm text-stone-500">
                  {p._count.wishes} {plural(p._count.wishes)}
                  {!p.linkedUserId && ` · opiekun: ${p.managers.map((m) => m.user.displayName).join(", ")}`}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function plural(n: number) {
  if (n === 1) return "życzenie";
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "życzenia" : "życzeń";
}

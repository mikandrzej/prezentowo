import { ActionForm, Submit } from "@/components/ActionForm";
import { VisibilityFields } from "@/components/VisibilityFields";
import { requireUser } from "@/server/session";
import { listCircles } from "@/server/circles";
import { listFriends } from "@/server/access";
import { createPersonAction } from "../../actions";

export default async function NewPersonPage() {
  const user = await requireUser();
  const [circles, friends] = await Promise.all([listCircles(user.id), listFriends(user.id)]);
  return (
    <div className="max-w-lg space-y-4">
      <h1>Nowa osoba</h1>
      <p className="text-sm text-stone-600">
        Np. dziecko, które nie ma własnego konta. Ty prowadzisz jego listę życzeń; możesz później dodać współopiekuna.
      </p>
      <ActionForm action={createPersonAction} className="card space-y-4">
        <div>
          <label className="label" htmlFor="name">Imię</label>
          <input id="name" name="name" className="input" required maxLength={60} />
        </div>
        <VisibilityFields
          circles={circles.map((c) => ({ id: c.id, name: c.name }))}
          friends={friends.map((f) => ({ id: f.id, name: f.displayName }))}
          selectedCircles={circles.map((c) => c.id)}
          selectedViewers={[]}
        />
        <Submit>Utwórz</Submit>
      </ActionForm>
    </div>
  );
}

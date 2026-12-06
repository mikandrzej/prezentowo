import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, ConfirmButton, Submit } from "@/components/ActionForm";
import { VisibilityFields } from "@/components/VisibilityFields";
import { requireUser } from "@/server/session";
import { getPersonSettings } from "@/server/persons";
import { listCircles } from "@/server/circles";
import { listFriends } from "@/server/access";
import { NotFoundError } from "@/server/errors";
import {
  addManagerAction,
  deletePersonAction,
  removeManagerAction,
  setVisibilityAction,
  updatePersonCardAction,
} from "../../../actions";

const CARD: { key: string; label: string; textarea?: boolean }[] = [
  { key: "clothingSize", label: "Rozmiar ubrań" },
  { key: "shoeSize", label: "Rozmiar buta" },
  { key: "colors", label: "Ulubione kolory" },
  { key: "interests", label: "Zainteresowania", textarea: true },
  { key: "dontBuy", label: "Czego NIE kupować", textarea: true },
  { key: "allergies", label: "Alergie", textarea: true },
  { key: "notes", label: "Inne uwagi", textarea: true },
];

export default async function PersonSettingsPage(props: PageProps<"/osoby/[id]/ustawienia">) {
  const { id } = await props.params;
  const user = await requireUser();
  const person = await getPersonSettings(user.id, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const [circles, friends] = await Promise.all([listCircles(user.id), listFriends(user.id)]);
  const isSelf = person.linkedUserId === user.id;
  const managerIds = person.managers.map((m) => m.userId);
  const values = person as unknown as Record<string, string | null>;

  return (
    <div className="max-w-xl space-y-8">
      <div>
        <Link href={`/osoby/${person.id}`} className="link text-sm">← {person.name}</Link>
        <h1 className="mt-1">Ustawienia: {person.name}</h1>
      </div>

      <section className="space-y-3">
        <h2>Karta osoby</h2>
        <p className="text-sm text-stone-600">Podpowiedzi dla darczyńców: rozmiary, kolory, czego unikać.</p>
        <ActionForm action={updatePersonCardAction} hidden={{ personId: person.id }} className="card space-y-4">
          {!person.linkedUserId && (
            <div>
              <label className="label" htmlFor="name">Imię</label>
              <input id="name" name="name" className="input" defaultValue={person.name} required maxLength={60} />
            </div>
          )}
          {CARD.map((f) => (
            <div key={f.key}>
              <label className="label" htmlFor={f.key}>{f.label}</label>
              {f.textarea ? (
                <textarea id={f.key} name={f.key} rows={2} className="input" defaultValue={values[f.key] ?? ""} maxLength={1000} />
              ) : (
                <input id={f.key} name={f.key} className="input" defaultValue={values[f.key] ?? ""} maxLength={1000} />
              )}
            </div>
          ))}
          <Submit>Zapisz kartę</Submit>
        </ActionForm>
      </section>

      <section className="space-y-3">
        <h2>Kto widzi {isSelf ? "moją listę" : "tę osobę"}</h2>
        <ActionForm action={setVisibilityAction} hidden={{ personId: person.id }} className="card space-y-4">
          <VisibilityFields
            circles={circles.map((c) => ({ id: c.id, name: c.name }))}
            friends={friends.filter((f) => !managerIds.includes(f.id)).map((f) => ({ id: f.id, name: f.displayName }))}
            selectedCircles={person.circles.map((c) => c.circleId)}
            selectedViewers={person.viewers.map((v) => v.userId)}
          />
          <Submit>Zapisz widoczność</Submit>
        </ActionForm>
      </section>

      {!person.linkedUserId && (
        <section className="space-y-3">
          <h2>Opiekunowie</h2>
          <p className="text-sm text-stone-600">
            Opiekun może dodawać i edytować życzenia oraz kartę osoby. Opiekunowie widzą też rezerwacje, więc wiedzą, co {person.name} dostanie.
          </p>
          <div className="card space-y-3">
            <ul className="space-y-2">
              {person.managers.map((m) => (
                <li key={m.userId} className="flex items-center justify-between gap-2 text-sm">
                  <span>{m.user.displayName}{m.userId === user.id && " (ty)"}</span>
                  {person.managers.length > 1 && (
                    <ConfirmButton
                      action={removeManagerAction}
                      hidden={{ personId: person.id, userId: m.userId }}
                      label={m.userId === user.id ? "Zrezygnuj" : "Usuń"}
                      question={m.userId === user.id ? "Przestać być opiekunem tej osoby?" : `Usunąć ${m.user.displayName} z opiekunów?`}
                    />
                  )}
                </li>
              ))}
            </ul>
            {friends.filter((f) => !managerIds.includes(f.id)).length > 0 && (
              <ActionForm action={addManagerAction} hidden={{ personId: person.id }} className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-3">
                <div className="flex-1">
                  <label className="label" htmlFor="userId">Dodaj współopiekuna</label>
                  <select id="userId" name="userId" className="input" required defaultValue="">
                    <option value="" disabled>Wybierz osobę z twoich gron…</option>
                    {friends.filter((f) => !managerIds.includes(f.id)).map((f) => (
                      <option key={f.id} value={f.id}>{f.displayName}</option>
                    ))}
                  </select>
                </div>
                <Submit className="btn-secondary">Dodaj</Submit>
              </ActionForm>
            )}
          </div>
        </section>
      )}

      {!person.linkedUserId && (
        <section className="space-y-3">
          <h2>Usuń osobę</h2>
          <ConfirmButton
            action={deletePersonAction}
            hidden={{ personId: person.id }}
            label="Usuń osobę i jej listę"
            question={`Na pewno usunąć ${person.name} wraz z całą listą życzeń i rezerwacjami? Tego nie da się cofnąć.`}
            confirmLabel="Usuń na zawsze"
            className="btn-secondary text-red-700"
          />
        </section>
      )}
    </div>
  );
}

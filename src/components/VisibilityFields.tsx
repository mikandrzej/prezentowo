type Option = { id: string; name: string };

export function VisibilityFields({
  circles,
  friends,
  selectedCircles,
  selectedViewers,
}: {
  circles: Option[];
  friends: Option[];
  selectedCircles: string[];
  selectedViewers: string[];
}) {
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="label">Pokazuj w gronach</legend>
        {circles.length === 0 && <p className="text-sm text-stone-500">Nie należysz jeszcze do żadnego grona.</p>}
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {circles.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="circleIds" value={c.id} defaultChecked={selectedCircles.includes(c.id)} />
              {c.name}
            </label>
          ))}
        </div>
      </fieldset>
      {friends.length > 0 && (
        <fieldset>
          <legend className="label">…oraz wybranym znajomym</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {friends.map((f) => (
              <label key={f.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="viewerIds" value={f.id} defaultChecked={selectedViewers.includes(f.id)} />
                {f.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}

import { FACTION_GROUPS, factionsFor } from "@/lib/opt/factions";

export function FactionSelect({
  game,
  value,
  onChange,
  required = false,
}: {
  game?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const groups = game ? [{ game, factions: factionsFor(game) }] : FACTION_GROUPS;
  const known = groups.some((group) => group.factions.includes(value));
  return (
    <label className="block text-sm font-medium text-muted">
      Faction
      <select
        value={value}
        required={required}
        onChange={(input) => onChange(input.target.value)}
        className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
      >
        <option value="">Choose a faction</option>
        {value && !known ? <option value={value}>{value}</option> : null}
        {groups.map((group) =>
          game ? (
            group.factions.map((faction) => (
              <option key={faction} value={faction}>
                {faction}
              </option>
            ))
          ) : (
            <optgroup key={group.game} label={group.game}>
              {group.factions.map((faction) => (
                <option key={`${group.game}-${faction}`} value={faction}>
                  {faction}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
    </label>
  );
}

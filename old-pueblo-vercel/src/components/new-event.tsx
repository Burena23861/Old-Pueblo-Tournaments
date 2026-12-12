import { useEffect, useState } from "react";
import { createEvent, pullBcpRoster, updateEvent } from "@/lib/opt/api";
import { toast } from "sonner";
import type { DeskEvent, Player, StaffMember } from "@/lib/opt/types";
import { act } from "@/components/act";
import { Button, Field, Sheet } from "@/components/ui";

const LOCATIONS = [
  "TGG: Tucson Mall",
  "TGG: ParkPlace",
  "TGG: Premium Outlets",
  "TGG: Mesa Outpost",
  "TGG: Davis-Monthan",
  "TGG: Luke AFB",
];

/** The TOs saved on a tournament, stored as one comma-separated name list. */
function splitHosts(value: string) {
  return value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Names for "Running the tournament": the approved accounts, plus any saved name that's no longer one. */
function hostChoices(staff: StaffMember[], picked: string[]) {
  const names = [...new Set(staff.map((member) => member.name.trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right),
  );
  for (const name of picked) {
    if (!names.some((item) => item.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  return names;
}

/** Tick every TO running the tournament. Saved as "Name, Name". */
function HostField({
  value,
  staff,
  onChange,
}: {
  value: string;
  staff: StaffMember[];
  onChange: (value: string) => void;
}) {
  const picked = splitHosts(value);
  const isPicked = (name: string) => picked.some((item) => item.toLowerCase() === name.toLowerCase());
  const names = hostChoices(staff, picked);
  const toggle = (name: string) =>
    onChange(
      (isPicked(name) ? picked.filter((item) => item.toLowerCase() !== name.toLowerCase()) : [...picked, name]).join(", "),
    );
  return (
    <fieldset>
      <legend className="text-sm font-medium text-muted">Running the tournament</legend>
      {names.length === 0 ? (
        <p className="mt-1.5 text-sm text-subtle">No approved accounts yet. Approve someone in Accounts to list them here.</p>
      ) : (
        <div className="mt-1.5 space-y-1">
          {names.map((name) => (
            <label key={name} className="flex h-11 cursor-pointer items-center gap-3 rounded-xl px-1 text-base text-fg">
              <input
                type="checkbox"
                checked={isPicked(name)}
                onChange={() => toggle(name)}
                className="size-5 shrink-0 accent-[var(--color-accent)]"
              />
              {name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** Tick any number of judges, chosen from players marked Judge. */
function JudgesField({
  value,
  players,
  onChange,
}: {
  value: string[];
  players: Player[];
  onChange: (value: string[]) => void;
}) {
  const judges = players
    .filter((player) => player.canJudge || value.includes(player.id))
    .sort((left, right) => left.displayName.localeCompare(right.displayName));
  return (
    <fieldset>
      <legend className="text-sm font-medium text-muted">Judges</legend>
      {judges.length === 0 ? (
        <p className="mt-1.5 text-sm text-subtle">
          No judges yet. Tick Judge on a player's sheet in Players to list them here.
        </p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {judges.map((player) => {
            const on = value.includes(player.id);
            return (
              <button
                key={player.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter((id) => id !== player.id) : [...value, player.id])}
                className={`h-11 rounded-xl border px-3 text-sm ${
                  on ? "border-transparent bg-fg font-medium text-bg" : "border-line text-muted"
                }`}
              >
                {player.displayName}
              </button>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

const GAMES = [
  "Warhammer 40,000",
  "Age of Sigmar",
  "Kill Team",
  "Warcry",
  "The Old World",
  "Necromunda",
  "Spearhead",
];

export function NewEvent({
  open,
  onOpenChange,
  players,
  staff,
  refresh,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  players: Player[];
  staff: StaffMember[];
  refresh: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [place, setPlace] = useState(LOCATIONS[0]);
  const [customPlace, setCustomPlace] = useState("");
  const [game, setGame] = useState("Warhammer 40,000");
  const [host, setHost] = useState("");
  const [judgeIds, setJudgeIds] = useState<string[]>([]);
  const [registrationCap, setRegistrationCap] = useState("32");
  const [roundHours, setRoundHours] = useState("2.5");
  const [roundCount, setRoundCount] = useState("5");
  const [bcp, setBcp] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Add tournament">
      <form
        className="space-y-3"
        onSubmit={async (submit) => {
          submit.preventDefault();
          setBusy(true);
          const venue = place === "custom" ? customPlace.trim() : place;
          const created = await act(
            () =>
              createEvent({
                data: {
                  name,
                  venue,
                  host,
                  judgeIds,
                  game,
                  startsOn,
                  registrationCap: Number(registrationCap),
                  roundMinutes: Math.round(Number(roundHours) * 60),
                  roundCount: Number(roundCount),
                },
              }),
            refresh,
            "Tournament added",
          );
          if (!created?.id) {
            setBusy(false);
            return;
          }
          const link = bcp.trim();
          if (link) {
            const roster = await act(() => pullBcpRoster({ data: { eventId: created.id, link } }), refresh);
            if (roster) {
              toast(
                roster.players
                  ? `Linked. ${roster.players} players on the roster${roster.created ? `, ${roster.created} new` : ""}.`
                  : "Linked, but that roster was empty.",
              );
            }
          }
          setBusy(false);
          setName("");
          setPlace(LOCATIONS[0]);
          setCustomPlace("");
          setBcp("");
          setHost("");
          setJudgeIds([]);
          onCreated(created.id);
          onOpenChange(false);
        }}
      >
        <Field label="Name" value={name} onChange={(input) => setName(input.target.value)} required autoFocus />
        <Field label="Date" type="date" value={startsOn} onChange={(input) => setStartsOn(input.target.value)} />
        <label className="block text-sm font-medium text-muted">
          Location
          <select
            value={place}
            onChange={(input) => setPlace(input.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
          >
            {LOCATIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value="custom">Add Location</option>
          </select>
        </label>
        {place === "custom" ? (
          <Field
            label="Location name"
            value={customPlace}
            onChange={(input) => setCustomPlace(input.target.value)}
            required
          />
        ) : null}
        <Field
          label="Game"
          list="opt-games"
          value={game}
          onChange={(input) => setGame(input.target.value)}
          required
        />
        <datalist id="opt-games">
          {GAMES.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="Player cap"
            inputMode="numeric"
            value={registrationCap}
            onChange={(input) => setRegistrationCap(input.target.value)}
            required
          />
          <Field
            label="Rounds"
            inputMode="numeric"
            value={roundCount}
            onChange={(input) => setRoundCount(input.target.value)}
            required
          />
          <Field
            label="Round hours"
            inputMode="decimal"
            value={roundHours}
            onChange={(input) => setRoundHours(input.target.value)}
            required
          />
        </div>
        <HostField value={host} staff={staff} onChange={setHost} />
        <JudgesField value={judgeIds} players={players} onChange={setJudgeIds} />
        <Field
          label="Best Coast Pairings"
          value={bcp}
          placeholder="https://www.bestcoastpairings.com/event/…"
          onChange={(input) => setBcp(input.target.value)}
        />
        <p className="text-sm text-subtle">Optional. Paste the event link to pull the roster when this tournament is added.</p>
        <p className="text-sm text-subtle">Starts upcoming, with its own floor code and cast clock.</p>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Adding" : "Add tournament"}
        </Button>
      </form>
    </Sheet>
  );
}

export function EditEvent({
  open,
  onOpenChange,
  event,
  players,
  staff,
  refresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: DeskEvent;
  players: Player[];
  staff: StaffMember[];
  refresh: () => void;
}) {
  const [name, setName] = useState(event.name);
  const [startsOn, setStartsOn] = useState(event.startsOn ?? "");
  const [place, setPlace] = useState(LOCATIONS.includes(event.venue) ? event.venue : "custom");
  const [customPlace, setCustomPlace] = useState(LOCATIONS.includes(event.venue) ? "" : event.venue);
  const [game, setGame] = useState(event.game);
  const [host, setHost] = useState(event.host);
  const [judgeIds, setJudgeIds] = useState<string[]>(event.judgeIds);
  const [registrationCap, setRegistrationCap] = useState(String(event.registrationCap));
  const [roundHours, setRoundHours] = useState(String(Math.round((event.roundMinutes / 60) * 100) / 100));
  const [roundCount, setRoundCount] = useState(String(event.roundCount));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(event.name);
    setStartsOn(event.startsOn ?? "");
    setPlace(LOCATIONS.includes(event.venue) ? event.venue : "custom");
    setCustomPlace(LOCATIONS.includes(event.venue) ? "" : event.venue);
    setGame(event.game);
    setHost(event.host);
    setJudgeIds(event.judgeIds);
    setRegistrationCap(String(event.registrationCap));
    setRoundHours(String(Math.round((event.roundMinutes / 60) * 100) / 100));
    setRoundCount(String(event.roundCount));
  }, [open, event.id]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Edit tournament">
      <form
        className="space-y-3"
        onSubmit={async (submit) => {
          submit.preventDefault();
          setBusy(true);
          const venue = place === "custom" ? customPlace.trim() : place;
          const saved = await act(
            () =>
              updateEvent({
                data: {
                  eventId: event.id,
                  name,
                  venue,
                  host,
                  judgeIds,
                  game,
                  startsOn,
                  registrationCap: Number(registrationCap),
                  roundMinutes: Math.round(Number(roundHours) * 60),
                  roundCount: Number(roundCount),
                },
              }),
            refresh,
            "Tournament updated",
          );
          setBusy(false);
          if (saved) onOpenChange(false);
        }}
      >
        <Field label="Name" value={name} onChange={(input) => setName(input.target.value)} required autoFocus />
        <Field label="Date" type="date" value={startsOn} onChange={(input) => setStartsOn(input.target.value)} />
        <label className="block text-sm font-medium text-muted">
          Location
          <select
            value={place}
            onChange={(input) => setPlace(input.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
          >
            {LOCATIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value="custom">Add Location</option>
          </select>
        </label>
        {place === "custom" ? (
          <Field
            label="Location name"
            value={customPlace}
            onChange={(input) => setCustomPlace(input.target.value)}
            required
          />
        ) : null}
        <Field label="Game" list="opt-games-edit" value={game} onChange={(input) => setGame(input.target.value)} required />
        <datalist id="opt-games-edit">
          {GAMES.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        <HostField value={host} staff={staff} onChange={setHost} />
        <JudgesField value={judgeIds} players={players} onChange={setJudgeIds} />
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="Player cap"
            inputMode="numeric"
            value={registrationCap}
            onChange={(input) => setRegistrationCap(input.target.value)}
            required
          />
          <Field
            label="Rounds"
            inputMode="numeric"
            value={roundCount}
            onChange={(input) => setRoundCount(input.target.value)}
            required
          />
          <Field
            label="Round hours"
            inputMode="decimal"
            value={roundHours}
            onChange={(input) => setRoundHours(input.target.value)}
            required
          />
        </div>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Saving" : "Save"}
        </Button>
      </form>
    </Sheet>
  );
}

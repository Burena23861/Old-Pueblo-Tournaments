import { useEffect, useState } from "react";
import { createEvent, pullBcpRoster, updateEvent } from "@/lib/opt/api";
import { toast } from "sonner";
import type { DeskEvent, Player } from "@/lib/opt/types";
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

const HOSTS = ["Brandon", "Devon", "Taylor", "Alex"];

function hostChoices(players: Player[], current: string) {
  const judges = players
    .filter((player) => player.canJudge)
    .map((player) => player.displayName.trim())
    .filter((name) => name && !HOSTS.some((host) => host.toLowerCase() === name.toLowerCase()));
  const extra = [...new Set(judges)].sort((left, right) => left.localeCompare(right));
  const names = [...HOSTS, ...extra];
  if (current && !names.some((name) => name.toLowerCase() === current.toLowerCase())) names.unshift(current);
  return names;
}

function HostField({
  value,
  players,
  onChange,
}: {
  value: string;
  players: Player[];
  onChange: (value: string) => void;
}) {
  const names = hostChoices(players, value);
  return (
    <label className="block text-sm font-medium text-muted">
      Running the tournament
      <select
        value={value}
        onChange={(input) => onChange(input.target.value)}
        className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
      >
        <option value="">Select</option>
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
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
  refresh,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  players: Player[];
  refresh: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [place, setPlace] = useState(LOCATIONS[0]);
  const [customPlace, setCustomPlace] = useState("");
  const [game, setGame] = useState("Warhammer 40,000");
  const [host, setHost] = useState("");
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
        <HostField value={host} players={players} onChange={setHost} />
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
  refresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: DeskEvent;
  players: Player[];
  refresh: () => void;
}) {
  const [name, setName] = useState(event.name);
  const [startsOn, setStartsOn] = useState(event.startsOn ?? "");
  const [place, setPlace] = useState(LOCATIONS.includes(event.venue) ? event.venue : "custom");
  const [customPlace, setCustomPlace] = useState(LOCATIONS.includes(event.venue) ? "" : event.venue);
  const [game, setGame] = useState(event.game);
  const [host, setHost] = useState(event.host);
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
        <HostField value={host} players={players} onChange={setHost} />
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

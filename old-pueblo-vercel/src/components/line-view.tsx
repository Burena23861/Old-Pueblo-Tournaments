import { useEffect, useState } from "react";
import { toast } from "sonner";
import { dropPlayer, pullBcpRoster, addPlayer, closeEvent, deleteEvent, setAward } from "@/lib/opt/api";
import { eventRecord, formatDay } from "@/lib/opt/logic";
import type { AwardKey, Desk, DeskEvent, SeatOffer } from "@/lib/opt/types";
import { AWARDS, PLACINGS } from "@/lib/opt/types";
import { act } from "@/components/act";
import { FactionSelect } from "@/components/faction-select";
import { EditEvent } from "@/components/new-event";
import { Badge, Button, Field, Sheet } from "@/components/ui";

export function LineView({
  desk,
  refresh,
  onAdd,
}: {
  desk: Desk;
  event?: DeskEvent | null;
  refresh: () => void;
  onAdd: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const chosen = desk.events.find((item) => item.id === selectedId) ?? null;
  if (!chosen) return <TournamentList desk={desk} onAdd={onAdd} onOpen={setSelectedId} />;
  return (
    <TournamentDetail
      key={chosen.id}
      desk={desk}
      event={chosen}
      refresh={refresh}
      onAdd={onAdd}
      onBack={() => setSelectedId(null)}
    />
  );
}

function TournamentList({
  desk,
  onAdd,
  onOpen,
}: {
  desk: Desk;
  onAdd: () => void;
  onOpen: (id: string) => void;
}) {
  const order = { live: 0, upcoming: 1, complete: 2 };
  const events = [...desk.events].sort((a, b) => order[a.status] - order[b.status] || (a.startsOn ?? "").localeCompare(b.startsOn ?? ""));
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-3xl text-fg">Tournaments</h2>
        <Button variant="ghost" onClick={onAdd}>
          Add
        </Button>
      </div>
      {events.length === 0 ? <p className="text-sm text-subtle">No tournaments yet.</p> : null}
      <ul className="space-y-2">
        {events.map((item) => {
          const players = desk.registrations.filter((reg) => reg.eventId === item.id && reg.status === "registered").length;
          const nameOf = (id: string) => (id ? desk.players.find((player) => player.id === id)?.displayName : undefined);
          const podium = [
            ["1st", nameOf(item.awards.winner)],
            ["2nd", nameOf(item.awards.second)],
            ["3rd", nameOf(item.awards.third)],
          ].filter((entry): entry is [string, string] => Boolean(entry[1]));
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpen(item.id)}
                className="flex w-full items-center gap-3 rounded-3xl border border-line bg-surface p-4 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-fg">{item.name}</span>
                  <span className="mt-1 block text-sm text-muted">
                    {[formatDay(item.startsOn), item.venue, item.host, `${players}/${item.registrationCap}`, item.currentRound > 0 ? `Round ${item.currentRound} of ${item.roundCount}` : `${item.roundCount} rounds`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {podium.length ? (
                    <span className="mt-1 block text-sm font-medium text-accent">
                      {podium.map(([place, name]) => `${place} ${name}`).join(" · ")}
                    </span>
                  ) : null}
                </span>
                <Status status={item.status} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Status({ status }: { status: DeskEvent["status"] }) {
  const label = status === "complete" ? "Closed" : status === "live" ? "Live" : "Upcoming";
  const tone = status === "live" ? "ok" : status === "complete" ? "neutral" : "warn";
  return <Badge tone={tone}>{label}</Badge>;
}

function TournamentDetail({
  desk,
  event,
  refresh,
  onAdd,
  onBack,
}: {
  desk: Desk;
  event: DeskEvent;
  refresh: () => void;
  onAdd: () => void;
  onBack: () => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [offer, setOffer] = useState<SeatOffer | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const regs = desk.registrations.filter((reg) => reg.eventId === event.id);
  const active = regs.filter((reg) => reg.status === "registered");
  const waiting = regs.filter((reg) => reg.status === "waitlist");
  const dropped = regs.filter((reg) => reg.status === "dropped");
  const notices = desk.notices.filter((notice) => notice.eventId === event.id);
  const closed = event.status === "complete";

  useEffect(() => {
    setLink(event.bcpEventId ? `https://www.bestcoastpairings.com/event/${event.bcpEventId}` : "");
  }, [event.id, event.bcpEventId]);

  return (
    <div className="space-y-4">
      <button type="button" className="text-sm text-muted" onClick={onBack}>
        All tournaments
      </button>
      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Field</p>
            <p className="font-display text-4xl tabular-nums text-fg">
              {active.length}
              <span className="text-2xl text-subtle">/{event.registrationCap}</span>
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {closed ? null : (
              <Button variant="ghost" onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            <Button variant="ghost" onClick={onAdd}>
              Add tournament
            </Button>
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          {waiting.length} waiting · {dropped.length} dropped · {event.roundCount} rounds
          {event.host ? ` · Run by ${hostNames(event.host)}` : ""}
          {closed ? " · Closed" : ""}
        </p>
        {event.judgeIds.length ? (
          <p className="mt-1 text-sm text-muted">
            Judges:{" "}
            {event.judgeIds
              .map((id) => desk.players.find((player) => player.id === id)?.displayName)
              .filter(Boolean)
              .join(", ")}
          </p>
        ) : null}
        {closed ? (
          <p className="mt-3 text-sm text-subtle">This tournament is closed. Players stay as they are.</p>
        ) : (
          <Button
            className="mt-3 w-full"
            variant={closing ? "danger" : "ghost"}
            disabled={busy}
            onClick={() => {
              if (!closing) {
                setClosing(true);
                return;
              }
              setClosing(false);
              setBusy(true);
              void act(() => closeEvent({ data: { eventId: event.id } }), refresh, "Tournament closed").finally(() =>
                setBusy(false),
              );
            }}
          >
            {closing ? "Confirm close" : "Close tournament"}
          </Button>
        )}
        {closing ? (
          <p className="mt-2 text-sm text-subtle">Players can no longer be added or dropped.</p>
        ) : null}
        <Button
          className="mt-2 w-full"
          variant={deleting ? "danger" : "ghost"}
          disabled={busy}
          onClick={() => {
            if (!deleting) {
              setDeleting(true);
              return;
            }
            setBusy(true);
            void act(() => deleteEvent({ data: { eventId: event.id } }), refresh, "Tournament deleted")
              .then((saved) => {
                if (saved) onBack();
              })
              .finally(() => setBusy(false));
          }}
        >
          {deleting ? "Confirm delete" : "Delete tournament"}
        </Button>
        {deleting ? (
          <p className="mt-2 text-sm text-subtle">Removes this tournament, its pairings, scores, cards, and proxies.</p>
        ) : null}
      </section>
      {closed ? <Awards desk={desk} event={event} refresh={refresh} /> : null}
      {closed ? <RoundResults desk={desk} event={event} /> : null}
      <EditEvent open={editing} onOpenChange={setEditing} event={event} players={desk.players} staff={desk.staff} refresh={refresh} />
      <section className="rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-medium text-fg">Best Coast Pairings</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Link the BCP event and pull the roster. Names, factions, drops, and list links come across. Scores stay on Current.
        </p>
        <form
          className="mt-3 space-y-3"
          onSubmit={async (submit) => {
            submit.preventDefault();
            setBusy(true);
            const result = await act(() => pullBcpRoster({ data: { eventId: event.id, link } }), refresh);
            setBusy(false);
            if (!result) return;
            toast(
              result.players
                ? `Linked. ${result.players} players on the roster${result.created ? `, ${result.created} new` : ""}.`
                : "Linked, but that roster was empty.",
            );
          }}
        >
          <Field
            label="Event link"
            value={link}
            placeholder="https://www.bestcoastpairings.com/event/…"
            onChange={(input) => setLink(input.target.value)}
            required
          />
          <Button type="submit" disabled={busy || closed} className="w-full">
            {closed ? "Roster locked" : event.bcpEventId ? "Pull roster" : "Link and pull roster"}
          </Button>
        </form>
      </section>
      {offer ? (
        <section className="rounded-3xl border border-line bg-surface p-4">
          <p className="text-sm text-muted">Seat offered to</p>
          <h2 className="font-display text-3xl text-fg">{offer.name}</h2>
          <p className="mt-2 text-sm leading-relaxed text-fg">{offer.body}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent text-sm font-medium text-accent-fg"
              href={`mailto:${offer.email}?subject=${encodeURIComponent("A seat opened")}&body=${encodeURIComponent(offer.body)}`}
            >
              Email
            </a>
            <a
              className="inline-flex h-11 items-center justify-center rounded-xl border border-line text-sm font-medium text-fg"
              href={`sms:?&body=${encodeURIComponent(offer.body)}`}
            >
              Text
            </a>
          </div>
        </section>
      ) : null}
      <section className="space-y-2">
        <h2 className="px-1 text-sm font-medium text-muted">Registered</h2>
        {active.map((reg) => {
          const player = desk.players.find((item) => item.id === reg.playerId);
          if (!player) return null;
          return (
            <article key={reg.id} className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-4">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-fg">{player.displayName}</p>
                <p className="text-sm text-muted">{reg.faction || player.faction}</p>
              </div>
              <Button
                variant={confirmId === player.id ? "danger" : "ghost"}
                disabled={closed}
                onClick={async () => {
                  if (confirmId !== player.id) {
                    setConfirmId(player.id);
                    return;
                  }
                  const result = await act(
                    () => dropPlayer({ data: { eventId: event.id, playerId: player.id } }),
                    refresh,
                  );
                  setConfirmId(null);
                  if (result?.promoted) {
                    setOffer(result.promoted);
                    toast(`Seat offered to ${result.promoted.name}`);
                  } else if (result) toast("Dropped. The waitlist is empty.");
                }}
              >
                {confirmId === player.id ? "Confirm drop" : "Drop"}
              </Button>
            </article>
          );
        })}
      </section>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="text-sm font-medium text-muted">Waitlist</h2>
          {closed ? null : (
            <button type="button" className="text-sm text-fg" onClick={() => setAdding(true)}>
              Add player
            </button>
          )}
        </div>
        {waiting.length === 0 ? <p className="text-sm text-subtle">No one is waiting.</p> : null}
        {waiting.map((reg, index) => {
          const player = desk.players.find((item) => item.id === reg.playerId);
          if (!player) return null;
          return (
            <article key={reg.id} className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised tabular-nums text-fg">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-fg">{player.displayName}</p>
                <p className="text-sm text-muted">{reg.faction || player.faction || "No faction"}</p>
                <p className="text-sm text-subtle">{[player.email, player.phone].filter(Boolean).join(" · ") || "No contact"}</p>
              </div>
              <Button
                variant={confirmId === player.id ? "danger" : "ghost"}
                disabled={closed}
                onClick={async () => {
                  if (confirmId !== player.id) {
                    setConfirmId(player.id);
                    return;
                  }
                  const result = await act(
                    () => dropPlayer({ data: { eventId: event.id, playerId: player.id } }),
                    refresh,
                    "Removed from the waitlist",
                  );
                  setConfirmId(null);
                  if (result) setOffer(null);
                }}
              >
                {confirmId === player.id ? "Confirm drop" : "Drop"}
              </Button>
            </article>
          );
        })}
      </section>
      <WaitlistForm
        open={adding}
        event={event}
        refresh={refresh}
        onOpenChange={setAdding}
      />
      <section className="space-y-2">
        <h2 className="px-1 text-sm font-medium text-muted">Notices</h2>
        {notices.length === 0 ? <p className="text-sm text-subtle">Drops and clock notices land here.</p> : null}
        {notices.map((notice) => (
          <article key={notice.id} className="rounded-3xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-fg">{notice.playerName || notice.channel}</p>
              <Badge tone="neutral">{notice.channel}</Badge>
            </div>
            <p className="mt-2 text-sm text-muted">{notice.body}</p>
            <button
              type="button"
              className="mt-2 h-11 text-sm text-muted"
              onClick={async () => {
                await navigator.clipboard.writeText(notice.body);
                toast("Notice copied");
              }}
            >
              Copy
            </button>
          </article>
        ))}
      </section>
    </div>
  );
}

function WaitlistForm({
  open,
  onOpenChange,
  event,
  refresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: DeskEvent;
  refresh: () => void;
}) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [faction, setFaction] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Add to the waitlist">
      <form
        className="space-y-3"
        onSubmit={async (submit) => {
          submit.preventDefault();
          setBusy(true);
          const saved = await act(
            () =>
              addPlayer({
                data: { displayName, email, phone, faction, eventId: event.id, waitlist: true },
              }),
            refresh,
            "Added to the waitlist",
          );
          setBusy(false);
          if (!saved) return;
          setDisplayName("");
          setEmail("");
          setPhone("");
          setFaction("");
          onOpenChange(false);
        }}
      >
        <Field label="Name" value={displayName} onChange={(input) => setDisplayName(input.target.value)} required />
        <Field label="Email" type="email" value={email} onChange={(input) => setEmail(input.target.value)} />
        <Field label="Phone" type="tel" value={phone} onChange={(input) => setPhone(input.target.value)} />
        <FactionSelect game={event.game} value={faction} onChange={setFaction} required />
        <Button type="submit" disabled={busy} className="w-full">
          Add to waitlist
        </Button>
      </form>
    </Sheet>
  );
}

/** Shown once a tournament is closed: the TO picks the winner and the three side awards. */
function Awards({ desk, event, refresh }: { desk: Desk; event: DeskEvent; refresh: () => void }) {
  const [saving, setSaving] = useState<AwardKey | null>(null);
  // Everyone who played: still registered at the end, or dropped partway through.
  const field = desk.registrations
    .filter((reg) => reg.eventId === event.id && reg.status !== "waitlist")
    .flatMap((reg) => {
      const player = desk.players.find((item) => item.id === reg.playerId);
      // The faction they played here, else their usual one.
      return player ? [{ id: player.id, name: player.displayName, faction: reg.faction || player.faction }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="rounded-3xl border border-line bg-surface p-4">
      <h2 className="font-medium text-fg">Awards</h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Pick who took each award. Records shown are wins–losses–draws at this tournament. A player can hold only one of
        1st, 2nd, and 3rd.
      </p>
      {field.length === 0 ? (
        <p className="mt-3 text-sm text-subtle">No players were registered for this tournament.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {AWARDS.map((award) => (
            <label key={award.key} className="block text-sm font-medium text-muted">
              {award.label}
              <select
                value={event.awards[award.key]}
                disabled={saving === award.key}
                onChange={(input) => {
                  const playerId = input.target.value;
                  setSaving(award.key);
                  void act(
                    () => setAward({ data: { eventId: event.id, award: award.key, playerId } }),
                    refresh,
                    playerId ? `${award.label} saved` : `${award.label} cleared`,
                  ).finally(() => setSaving(null));
                }}
                className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg"
              >
                <option value="">Not picked yet</option>
                {field
                  .filter(
                    (player) =>
                      !PLACINGS.includes(award.key) ||
                      !PLACINGS.some((place) => place !== award.key && event.awards[place] === player.id),
                  )
                  .map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.name}
                    {player.faction ? ` · ${player.faction}` : ""} ({eventRecord(desk.matches, event.id, player.id)})
                  </option>
                  ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}

/** Shown once a tournament is closed: one tab per round with every pairing and its score. */
function RoundResults({ desk, event }: { desk: Desk; event: DeskEvent }) {
  const matches = desk.matches.filter((match) => match.eventId === event.id);
  const rounds = [...new Set(matches.map((match) => match.roundNumber))].sort((a, b) => a - b);
  const [picked, setPicked] = useState<number | null>(null);
  const round = picked != null && rounds.includes(picked) ? picked : rounds[0];

  // The faction each player brought to this tournament, else their usual one.
  const factionOf = (playerId: string | null) => {
    if (!playerId) return "";
    const reg = desk.registrations.find((item) => item.eventId === event.id && item.playerId === playerId);
    return reg?.faction || desk.players.find((player) => player.id === playerId)?.faction || "";
  };
  // Victory points taken off by yellow cards in a round (round 1 also holds cards issued before pairing).
  const penalty = (playerId: string | null, roundNumber: number) =>
    playerId
      ? desk.infractions
          .filter(
            (card) =>
              card.eventId === event.id &&
              card.playerId === playerId &&
              card.card === "yellow" &&
              (card.roundNumber === roundNumber || (card.roundNumber == null && roundNumber === 1)),
          )
          .reduce((sum, card) => sum + card.points, 0)
      : 0;

  return (
    <section className="rounded-3xl border border-line bg-surface p-4">
      <h2 className="font-medium text-fg">Results</h2>
      {rounds.length === 0 ? (
        <p className="mt-2 text-sm text-subtle">No rounds were paired in this tournament.</p>
      ) : (
        <>
          <div role="tablist" aria-label="Rounds" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
            {rounds.map((number) => (
              <button
                key={number}
                type="button"
                role="tab"
                aria-selected={number === round}
                onClick={() => setPicked(number)}
                className={`h-11 shrink-0 rounded-xl border px-4 text-sm font-medium ${
                  number === round ? "border-transparent bg-fg text-bg" : "border-line text-muted"
                }`}
              >
                Round {number}
              </button>
            ))}
          </div>
          <ul role="tabpanel" aria-label={`Round ${round}`} className="mt-3 divide-y divide-line">
            {matches
              .filter((match) => match.roundNumber === round)
              .sort((a, b) => a.tableNumber - b.tableNumber)
              .map((match) => {
                const bye = !match.playerBId;
                const sides = [
                  { id: match.playerAId, name: match.nameA, score: match.scoreA, won: match.result === "a" },
                  { id: match.playerBId, name: match.nameB ?? "Bye", score: match.scoreB, won: match.result === "b" },
                ];
                return (
                  <li key={match.id} className="py-3">
                    <p className="text-xs text-subtle">
                      Table {match.tableNumber}
                      {match.result === "draw" ? " · Draw" : match.result === "pending" ? " · Not scored" : ""}
                    </p>
                    {bye ? (
                      <p className="mt-1 text-sm text-fg">
                        <span className="font-medium">{match.nameA}</span> <span className="text-muted">had the bye</span>
                      </p>
                    ) : (
                      sides.map((side) => {
                        const fine = penalty(side.id, match.roundNumber);
                        const faction = factionOf(side.id);
                        return (
                          <div key={side.id ?? "bye"} className="mt-1 flex items-baseline justify-between gap-3">
                            <span className="min-w-0">
                              <span className={side.won ? "font-semibold text-fg" : "text-muted"}>{side.name}</span>
                              {faction ? <span className="block truncate text-xs text-subtle">{faction}</span> : null}
                            </span>
                            <span className="shrink-0 text-right tabular-nums">
                              <span className={side.won ? "font-semibold text-fg" : "text-muted"}>{side.score}</span>
                              {fine ? <span className="block text-xs text-warn">−{fine} VP</span> : null}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </section>
  );
}

/** "A", "A & B", "A, B & C" from the saved "A, B, C". */
function hostNames(value: string) {
  const names = value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}` : (names[0] ?? "");
}

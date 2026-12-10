import { useMemo, useState } from "react";
import { addPlayer, decideModel, deletePlayer, dropPlayer, issueCard, linkPlayer, removeCard, setCanJudge, setPrefer, setRegistration, updateList } from "@/lib/opt/api";
import { auditList, categoryLabel, dropRate, eventRecord, formatDay, kindLabel, playerRecord, recordLine, reputation, YELLOW_REASONS, yellowReason } from "@/lib/opt/logic";
import { factionsFor } from "@/lib/opt/factions";
import type { Desk, DeskEvent, Player } from "@/lib/opt/types";
import { AWARDS, FORCE_DISPOSITIONS, forceDisposition, type ForceDisposition } from "@/lib/opt/types";
import { act } from "@/components/act";
import { FactionSelect } from "@/components/faction-select";
import { ModelArt } from "@/components/model-art";
import { Badge, Button, Field, Sheet, Area } from "@/components/ui";

export function PlayersView({
  desk,
  event,
  refresh,
}: {
  desk: Desk;
  event: DeskEvent;
  refresh: () => void;
}) {
  const [segment, setSegment] = useState<"roster" | "cards">("roster");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const players = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return desk.players.filter((player) => {
      if (!needle) return true;
      return (
        player.displayName.toLowerCase().includes(needle) ||
        player.faction.toLowerCase().includes(needle) ||
        player.email.toLowerCase().includes(needle)
      );
    });
  }, [desk.players, query]);
  const selected = desk.players.find((player) => player.id === openId) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button variant={segment === "roster" ? "quiet" : "ghost"} onClick={() => setSegment("roster")}>
          Roster
        </Button>
        <Button variant={segment === "cards" ? "quiet" : "ghost"} onClick={() => setSegment("cards")}>
          Cards
        </Button>
        <Button variant="ghost" className="ml-auto" onClick={() => setAdding(true)}>
          Add player
        </Button>
      </div>
      {segment === "roster" ? (
        <>
          <input
            value={query}
            onChange={(input) => setQuery(input.target.value)}
            placeholder="Search the meta"
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-fg outline-none focus-visible:border-accent"
          />
          <ul className="space-y-2">
            {players.map((player) => {
              const pending = desk.models.filter((model) => model.playerId === player.id && model.status === "pending");
              return (
              <li key={player.id} className="flex items-center gap-2 rounded-3xl border border-line bg-surface p-3">
                <button
                  type="button"
                  onClick={() => setOpenId(player.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-fg">{player.displayName}</span>
                      <Rep player={player} />
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      {player.faction || "No faction"} · {recordLine(player)}
                      {rosterLine(player.id, desk)}
                    </span>
                  </span>
                  <span className="text-right text-xs text-subtle">
                    {player.eventsPlayed} {player.eventsPlayed === 1 ? "event" : "events"}
                    <span className="mt-1 block">{player.bcpLinked ? "BCP" : "Unlinked"}</span>
                    {player.canJudge ? <span className="mt-1 block text-fg">Judge</span> : null}
                  </span>
                </button>
                {pending.length ? (
                  <Button
                    className="shrink-0 px-3"
                    onClick={() =>
                      act(
                        async () => {
                          for (const model of pending) {
                            await decideModel({ data: { id: model.id, status: "approved", note: "" } });
                          }
                        },
                        refresh,
                        pending.length === 1 ? "Proxy approved" : `${pending.length} proxies approved`,
                      )
                    }
                  >
                    Approve
                  </Button>
                ) : null}
              </li>
              );
            })}
          </ul>
        </>
      ) : (
        <ul className="space-y-2">
          {desk.infractions.map((card) => (
            <li key={card.id} className="flex items-start justify-between gap-3 rounded-3xl border border-line bg-surface p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-fg">{card.playerName}</p>
                  <Badge tone={card.card === "red" ? "danger" : "warn"}>{card.card === "red" ? "Red" : "Yellow"}</Badge>
                </div>
                <p className="mt-1 text-sm text-fg">{card.eventName || "No tournament"}</p>
                <p className="mt-1 text-sm text-muted">
                  {categoryLabel(card.category)}
                  {card.points > 0 ? ` · −${card.points} VP` : ""}
                  {card.roundNumber ? ` · Round ${card.roundNumber}` : ""}
                </p>
                {card.note ? <p className="mt-2 text-sm text-fg">{card.note}</p> : null}
              </div>
              <Button
                variant={removing === card.id ? "danger" : "ghost"}
                className="shrink-0 px-3"
                onClick={() => {
                  if (removing !== card.id) {
                    setRemoving(card.id);
                    return;
                  }
                  setRemoving(null);
                  void act(() => removeCard({ data: { id: card.id } }), refresh, "Card removed");
                }}
              >
                {removing === card.id ? "Confirm" : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {selected ? (
        <Dossier
          key={selected.id}
          player={selected}
          desk={desk}
          event={event}
          refresh={refresh}
          onClose={() => setOpenId(null)}
        />
      ) : null}
      <AddPlayer open={adding} onOpenChange={setAdding} refresh={refresh} />
    </div>
  );
}

function rosterLine(playerId: string, desk: Desk) {
  const record = playerRecord(playerId, desk.matches, desk.infractions, desk.registrations);
  if (record.averageVp == null && record.dispositions.every((item) => item.count === 0) && record.firstGames + record.secondGames === 0) {
    return "";
  }
  const bits = [
    record.averageVp == null ? "" : `${record.totalVp} VP · ${record.averageVp} avg`,
    record.firstGames ? `1st ${Math.round((record.firstWins / record.firstGames) * 100)}%` : "",
    record.secondGames ? `2nd ${Math.round((record.secondWins / record.secondGames) * 100)}%` : "",
  ].filter(Boolean);
  return bits.length ? ` · ${bits.join(" · ")}` : "";
}

function DispositionPick({ value, onPick }: { value: string; onPick: (prefer: ForceDisposition) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {FORCE_DISPOSITIONS.map((item) => (
        <Button key={item.id} variant={value === item.id ? "quiet" : "ghost"} onClick={() => onPick(item.id)}>
          {item.label}
        </Button>
      ))}
    </div>
  );
}

function Rep({ player }: { player: Player }) {
  const flag = reputation(player);
  if (flag === "clear") return null;
  return <Badge tone={flag === "card" ? "danger" : "warn"}>{flag === "card" ? "Red card" : "Watch"}</Badge>;
}

function Dossier({
  player,
  desk,
  event,
  refresh,
  onClose,
}: {
  player: Player;
  desk: Desk;
  event: DeskEvent;
  refresh: () => void;
  onClose: () => void;
}) {
  const reg = desk.registrations.find((item) => item.eventId === event.id && item.playerId === player.id);
  const [email, setEmail] = useState(player.email);
  const [linked, setLinked] = useState(player.bcpLinked);
  const [card, setCard] = useState<"yellow" | "red" | null>(null);
  const [category, setCategory] = useState("list");
  const [points, setPoints] = useState(20);
  const [note, setNote] = useState("");
  const [list, setList] = useState(reg?.lockedList ?? "");
  const [seatFaction, setSeatFaction] = useState<Record<string, string>>({});
  const [preferPick, setPreferPick] = useState<Record<string, ForceDisposition>>({});
  const [removing, setRemoving] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const models = desk.models.filter((model) => model.playerId === player.id);
  const cards = desk.infractions.filter((item) => item.playerId === player.id);
  const issues = reg ? auditList(reg.lockedList, models) : [];
  const record = playerRecord(player.id, desk.matches, desk.infractions, desk.registrations);
  const rateLine = (wins: number, games: number) => (games ? `${Math.round((wins / games) * 100)}% · ${wins}/${games}` : "—");

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={player.displayName}>
      <p className="text-sm text-muted">{player.faction || "No faction listed"}</p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          [recordLine(player), "W–L–D"],
          [String(player.eventsPlayed), "Events"],
          [`${Math.round(dropRate(player.drops, player.eventsPlayed) * 100)}%`, "Drop rate"],
        ].map(([value, label]) => (
          <div key={label} className="rounded-2xl bg-bg p-3">
            <dt className="font-display text-2xl tabular-nums text-fg">{value}</dt>
            <dd className="text-xs text-subtle">{label}</dd>
          </div>
        ))}
      </dl>
      <section className="mt-4 space-y-3 rounded-2xl bg-bg p-3">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div>
            <p className="font-display text-2xl tabular-nums text-fg">{record.totalVp}</p>
            <p className="text-xs text-subtle">Total VP</p>
          </div>
          <div>
            <p className="font-display text-2xl tabular-nums text-fg">{record.averageVp ?? "—"}</p>
            <p className="text-xs text-subtle">Avg VP / event</p>
          </div>
          <div>
            <p className="font-display text-2xl tabular-nums text-fg">{rateLine(record.firstWins, record.firstGames)}</p>
            <p className="text-xs text-subtle">Win rate going 1st</p>
          </div>
          <div>
            <p className="font-display text-2xl tabular-nums text-fg">{rateLine(record.secondWins, record.secondGames)}</p>
            <p className="text-xs text-subtle">Win rate going 2nd</p>
          </div>
        </div>
        <div>
          <p className="text-sm text-muted">Force disposition</p>
          <div className="mt-2">
            <DispositionPick
              value={player.prefer}
              onPick={(prefer) =>
                act(() => setPrefer({ data: { playerId: player.id, prefer } }), refresh, "Disposition saved")
              }
            />
          </div>
          <p className="mt-2 text-sm text-subtle">
            {record.dispositions.map((item) => `${item.label} × ${item.count}`).join(" · ")}
          </p>
        </div>
      </section>
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge tone={player.yellows ? "warn" : "neutral"}>{player.yellows} yellow</Badge>
        <Badge tone={player.reds ? "danger" : "neutral"}>{player.reds} red</Badge>
        <Rep player={player} />
      </div>
      <form
        className="mt-4 space-y-3"
        onSubmit={async (submit) => {
          submit.preventDefault();
          await act(
            () => linkPlayer({ data: { playerId: player.id, email, linked } }),
            refresh,
            linked ? "BCP profile linked" : "Profile saved",
          );
        }}
      >
        <Field label="BCP email" type="email" value={email} onChange={(input) => setEmail(input.target.value)} />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={linked} onChange={(input) => setLinked(input.target.checked)} />
          Linked to Best Coast Pairings
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={player.canJudge}
            onChange={(input) =>
              act(
                () => setCanJudge({ data: { playerId: player.id, canJudge: input.target.checked } }),
                refresh,
                input.target.checked ? "Can judge" : "Judge mark removed",
              )
            }
          />
          Can judge
        </label>
        <Button type="submit" variant="ghost">
          Save link
        </Button>
      </form>
      <Button
        className="mt-4 w-full"
        variant={deleting ? "danger" : "ghost"}
        onClick={() => {
          if (!deleting) {
            setDeleting(true);
            return;
          }
          void act(() => deletePlayer({ data: { playerId: player.id } }), refresh, "Player deleted").then((saved) => {
            if (saved) onClose();
          });
        }}
      >
        {deleting ? "Confirm delete" : "Delete player"}
      </Button>
      {deleting ? (
        <p className="mt-2 text-sm text-subtle">Removes this player, their cards, proxies, and the games they were in.</p>
      ) : null}
      <div className="mt-5 space-y-2">
        <h3 className="text-sm font-medium text-muted">Tournaments</h3>
        {desk.events.length === 0 ? <p className="text-sm text-subtle">Add a tournament first.</p> : null}
        {desk.events.map((item) => {
          const seat = desk.registrations.find((entry) => entry.eventId === item.id && entry.playerId === player.id);
          const label = seat?.status === "registered" ? "Registered" : seat?.status === "waitlist" ? "Waitlist" : seat ? "Dropped" : "Not in";
          const listed = factionsFor(item.game);
          const currentArmy = seat?.faction || player.faction;
          const seatFactionValue = seatFaction[item.id] ?? (listed.includes(currentArmy) || currentArmy ? currentArmy : "");
          const seated = seat?.status === "registered" || seat?.status === "waitlist";
          const chosenPrefer = preferPick[item.id] ?? forceDisposition(seat?.prefer || player.prefer);
          return (
            <div key={item.id} className="rounded-2xl bg-bg p-3">
              <p className="font-medium text-fg">{item.name}</p>
              <p className="mt-1 text-sm text-muted">{label}</p>
              {item.status === "complete" ? (
                <p className="mt-2 text-sm text-subtle">
                  Closed{currentArmy && seat ? ` · ${currentArmy}` : ""}
                </p>
              ) : seated ? (
                <div className="mt-2 space-y-2">
                  <FactionSelect
                    game={item.game}
                    value={seatFactionValue}
                    onChange={(value) => {
                      setSeatFaction((current) => ({ ...current, [item.id]: value }));
                      if (!value || !seat) return;
                      void act(
                        () =>
                          setRegistration({
                            data: {
                              eventId: item.id,
                              playerId: player.id,
                              status: seat.status === "waitlist" ? "waitlist" : "registered",
                              faction: value,
                            },
                          }),
                        refresh,
                        "Faction updated",
                      );
                    }}
                  />
                  <DispositionPick
                    value={chosenPrefer}
                    onPick={(prefer) => {
                      setPreferPick((current) => ({ ...current, [item.id]: prefer }));
                      if (!seat) return;
                      void act(
                        () =>
                          setRegistration({
                            data: {
                              eventId: item.id,
                              playerId: player.id,
                              status: seat.status === "waitlist" ? "waitlist" : "registered",
                              faction: seat.faction || seatFactionValue,
                              prefer,
                            },
                          }),
                        refresh,
                        "Disposition saved",
                      );
                    }}
                  />
                  <Button
                    variant="ghost"
                    onClick={() =>
                      act(() => dropPlayer({ data: { eventId: item.id, playerId: player.id } }), refresh, "Dropped")
                    }
                  >
                    Drop
                  </Button>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  <FactionSelect
                    game={item.game}
                    value={seatFactionValue}
                    onChange={(value) => setSeatFaction((current) => ({ ...current, [item.id]: value }))}
                  />
                  <DispositionPick
                    value={chosenPrefer}
                    onPick={(prefer) => setPreferPick((current) => ({ ...current, [item.id]: prefer }))}
                  />
                  <div className="flex gap-2">
                    <Button
                      disabled={!seatFactionValue}
                      onClick={() =>
                        act(
                          () =>
                            setRegistration({
                              data: {
                                eventId: item.id,
                                playerId: player.id,
                                status: "registered",
                                faction: seatFactionValue,
                                prefer: chosenPrefer,
                              },
                            }),
                          refresh,
                          "Registered",
                        )
                      }
                    >
                      Register
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={!seatFactionValue}
                      onClick={() =>
                        act(
                          () =>
                            setRegistration({
                              data: {
                                eventId: item.id,
                                playerId: player.id,
                                status: "waitlist",
                                faction: seatFactionValue,
                                prefer: chosenPrefer,
                              },
                            }),
                          refresh,
                          "Added to the waitlist",
                        )
                      }
                    >
                      Waitlist
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-4">
        <h3 className="text-sm font-medium text-muted">This event</h3>
        {reg ? (
          <div className="mt-2 space-y-2">
            <p className="text-sm text-fg">
              {reg.status === "registered" ? "Registered" : reg.status === "waitlist" ? "Waitlist" : "Dropped"}
              {reg.listName ? ` · ${reg.listName}` : ""}
            </p>
            {reg.lockedList ? <p className="whitespace-pre-wrap text-sm text-muted">{reg.lockedList}</p> : null}
            {issues.map((issue) => (
              <p key={issue} className="text-sm text-warn">
                {issue}
              </p>
            ))}
            <Area label="Locked list" value={list} onChange={(input) => setList(input.target.value)} />
            <Button
              variant="quiet"
              onClick={() =>
                act(
                  () => updateList({ data: { id: reg.id, listName: reg.listName, lockedList: list } }),
                  refresh,
                  "List saved",
                )
              }
            >
              Save list
            </Button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-subtle">Not in {event.name}. Use Tournaments above to add them.</p>
        )}
      </div>
      <RecentTournaments player={player} desk={desk} />
      <div className="mt-5">
        <h3 className="text-sm font-medium text-muted">Gallery</h3>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {models.map((model) => (
            <div key={model.id} className="overflow-hidden rounded-2xl border border-line">
              <div className="aspect-[3/4]">
                <ModelArt imageKey={model.imageKey} photos={model.photos} name={model.name} />
              </div>
              <p className="p-2 text-xs text-muted">
                {model.name}
                <span className="mt-1 block">{kindLabel(model.kind)} · {model.status}</span>
              </p>
              {model.status === "pending" ? (
                <Button
                  className="m-2 mt-0 h-9 w-[calc(100%-1rem)] px-2 text-xs"
                  onClick={() =>
                    act(
                      () => decideModel({ data: { id: model.id, status: "approved", note: "" } }),
                      refresh,
                      "Proxy approved",
                    )
                  }
                >
                  Approve
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-5 space-y-2">
        <h3 className="text-sm font-medium text-muted">Issue a card</h3>
        <p className="text-sm text-subtle">A yellow card takes victory points off this round’s score.</p>
        <div className="flex gap-2">
          <Button variant={card === "yellow" ? "quiet" : "ghost"} onClick={() => setCard("yellow")}>
            Yellow
          </Button>
          <Button variant={card === "red" ? "quiet" : "ghost"} onClick={() => setCard("red")}>
            Red
          </Button>
        </div>
        {card ? (
          <form
            className="space-y-2"
            onSubmit={async (submit) => {
              submit.preventDefault();
              const reason = yellowReason(category);
              const taken = card === "yellow" ? (reason && reason.min !== reason.max ? points : reason?.points ?? 0) : 0;
              const saved = await act(
                () =>
                  issueCard({
                    data: {
                      eventId: event.id,
                      playerId: player.id,
                      card,
                      category: card === "yellow" ? category : "other",
                      note,
                      points: taken,
                    },
                  }),
                refresh,
                card === "red" ? "Red card logged" : `${taken} victory points off the score`,
              );
              if (saved) {
                setNote("");
                setCard(null);
              }
            }}
          >
            {card === "yellow" ? (
              <>
                <label className="block text-sm text-muted">
                  Infraction
                  <select
                    value={category}
                    onChange={(input) => {
                      const next = yellowReason(input.target.value);
                      setCategory(input.target.value);
                      if (next) setPoints(next.points);
                    }}
                    className="mt-1 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
                  >
                    {YELLOW_REASONS.map((reason) => (
                      <option key={reason.id} value={reason.id}>
                        {reason.label} · {reason.min === reason.max ? `−${reason.points}` : `−${reason.min} to −${reason.max}`} VP
                      </option>
                    ))}
                  </select>
                </label>
                {yellowReason(category)?.min !== yellowReason(category)?.max ? (
                  <Field
                    label="Victory points"
                    inputMode="numeric"
                    value={String(points)}
                    onChange={(input) => setPoints(Number(input.target.value))}
                  />
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted">A red card stays on the record. It does not take victory points by itself.</p>
            )}
            <Field label="Note" value={note} onChange={(input) => setNote(input.target.value)} />
            <Button type="submit">{card === "yellow" ? `Take ${yellowReason(category)?.min !== yellowReason(category)?.max ? points : yellowReason(category)?.points ?? 0} VP` : "Log red card"}</Button>
          </form>
        ) : null}
        <ul className="space-y-2">
          {cards.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 text-sm text-muted">
              <span>
                <span className={item.card === "red" ? "text-danger" : "text-warn"}>
                  {item.card === "red" ? "Red" : "Yellow"}
                  {item.points > 0 ? ` −${item.points} VP` : ""}
                </span>
                {" · "}
                {categoryLabel(item.category)}
                {item.eventName ? ` · ${item.eventName}` : ""}
                {item.roundNumber ? ` · Round ${item.roundNumber}` : ""}
                {item.note ? ` — ${item.note}` : ""}
              </span>
              <button
                type="button"
                className={removing === item.id ? "text-danger" : "text-muted"}
                onClick={() => {
                  if (removing !== item.id) {
                    setRemoving(item.id);
                    return;
                  }
                  setRemoving(null);
                  void act(() => removeCard({ data: { id: item.id } }), refresh, "Card removed");
                }}
              >
                {removing === item.id ? "Confirm" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

function AddPlayer({
  open,
  onOpenChange,
  refresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refresh: () => void;
}) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [faction, setFaction] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Add a player">
      <form
        className="space-y-3"
        onSubmit={async (submit) => {
          submit.preventDefault();
          setBusy(true);
          const saved = await act(
            () => addPlayer({ data: { displayName, email, phone, faction, eventId: "" } }),
            refresh,
            "Player added",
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
        <FactionSelect value={faction} onChange={setFaction} required />
        <Button type="submit" disabled={busy} className="w-full">
          Add player
        </Button>
      </form>
    </Sheet>
  );
}

/** The player's last three tournaments, each with every round they played and the score. */
function RecentTournaments({ player, desk }: { player: Player; desk: Desk }) {
  // Tournaments they took part in: registered or dropped (not waitlist), or paired in a round.
  const played = new Set<string>();
  for (const reg of desk.registrations) {
    if (reg.playerId === player.id && reg.status !== "waitlist") played.add(reg.eventId);
  }
  for (const match of desk.matches) {
    if (match.playerAId === player.id || match.playerBId === player.id) played.add(match.eventId);
  }
  const recent = desk.events
    .filter((event) => played.has(event.id))
    .sort((a, b) => {
      if (a.startsOn === b.startsOn) return 0;
      if (!a.startsOn) return 1;
      if (!b.startsOn) return -1;
      return b.startsOn.localeCompare(a.startsOn);
    })
    .slice(0, 3);

  return (
    <div className="mt-5">
      <h3 className="text-sm font-medium text-muted">Recent tournaments</h3>
      {recent.length === 0 ? (
        <p className="mt-2 text-sm text-subtle">No tournaments played yet.</p>
      ) : (
        <div className="mt-2 space-y-3">
          {recent.map((event) => {
            const reg = desk.registrations.find((item) => item.eventId === event.id && item.playerId === player.id);
            const faction = reg?.faction || player.faction;
            const awards = AWARDS.filter((award) => event.awards[award.key] === player.id);
            const rounds = desk.matches
              .filter((match) => match.eventId === event.id && (match.playerAId === player.id || match.playerBId === player.id))
              .sort((a, b) => a.roundNumber - b.roundNumber);
            return (
              <div key={event.id} className="rounded-2xl border border-line p-3">
                <p className="font-medium text-fg">{event.name}</p>
                <p className="text-xs text-subtle">
                  {[
                    event.startsOn ? formatDay(event.startsOn) : "",
                    event.status === "complete" ? "Closed" : event.status === "live" ? "Live" : "Upcoming",
                    faction,
                    reg?.status === "dropped" ? "Dropped" : "",
                    `Record ${eventRecord(desk.matches, event.id, player.id)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {awards.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {awards.map((award) => (
                      <Badge key={award.key} tone="ok">
                        {award.label}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                {rounds.length === 0 ? (
                  <p className="mt-2 text-sm text-subtle">No rounds paired.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-line">
                    {rounds.map((match) => {
                      const isA = match.playerAId === player.id;
                      const mine = isA ? match.scoreA : match.scoreB;
                      const theirs = isA ? match.scoreB : match.scoreA;
                      const opponentId = isA ? match.playerBId : match.playerAId;
                      const opponent = isA ? match.nameB : match.nameA;
                      const outcome =
                        match.result === "pending"
                          ? "Not scored"
                          : match.result === "draw"
                            ? "Draw"
                            : (match.result === "a") === isA
                              ? "Win"
                              : "Loss";
                      const oppFaction = opponentId
                        ? desk.registrations.find((item) => item.eventId === event.id && item.playerId === opponentId)?.faction ||
                          desk.players.find((item) => item.id === opponentId)?.faction ||
                          ""
                        : "";
                      return (
                        <li key={match.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                          <span className="min-w-0">
                            <span className="text-fg">Round {match.roundNumber}</span>
                            <span className="block truncate text-xs text-subtle">
                              {opponentId ? `vs ${opponent ?? "Unknown"}${oppFaction ? ` · ${oppFaction}` : ""}` : "Bye"}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span
                              className={`block text-xs font-medium ${
                                outcome === "Win" ? "text-ok" : outcome === "Loss" ? "text-danger" : "text-muted"
                              }`}
                            >
                              {outcome}
                            </span>
                            {opponentId && match.result !== "pending" ? (
                              <span className="tabular-nums text-fg">
                                {mine}–{theirs}
                              </span>
                            ) : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { clockLeft, eventRecord, formatMS, reputation, vpPenalty, YELLOW_REASONS, yellowReason } from "@/lib/opt/logic";
import type { ClockSide, DeskMatch, Infraction, MatchResult, Player } from "@/lib/opt/types";
import { Badge, Button, Field } from "@/components/ui";

type Patch = {
  id: string;
  scoreA: number;
  scoreB: number;
  result: MatchResult;
  firstSide: "" | "a" | "b";
  clockA: number | null;
  clockB: number | null;
  clockRunning: ClockSide;
};

export function TableRow({
  match,
  players,
  cards,
  matches,
  eventOnly = false,
  now,
  busy,
  onSave,
  onCard,
}: {
  match: DeskMatch;
  players: Player[];
  cards: Infraction[];
  matches?: DeskMatch[];
  eventOnly?: boolean;
  now: number | null;
  busy: boolean;
  onSave: (patch: Patch) => void;
  onCard: (input: { playerId: string; category: string; points: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [scoreA, setScoreA] = useState(String(match.scoreA));
  const [scoreB, setScoreB] = useState(String(match.scoreB));
  const [firstSide, setFirstSide] = useState<"" | "a" | "b">(match.firstSide);
  useEffect(() => {
    setScoreA(String(match.scoreA));
    setScoreB(String(match.scoreB));
    setFirstSide(match.firstSide);
  }, [match.id, match.scoreA, match.scoreB, match.firstSide]);

  const playerA = players.find((player) => player.id === match.playerAId);
  const playerB = match.playerBId ? players.find((player) => player.id === match.playerBId) : undefined;
  const recordA = eventOnly && matches ? eventRecord(matches, match.eventId, match.playerAId) : null;
  const recordB =
    eventOnly && matches && match.playerBId ? eventRecord(matches, match.eventId, match.playerBId) : null;
  const flagA = playerA ? (eventOnly ? eventFlag(cards, match.eventId, playerA.id) : reputation(playerA)) : "clear";
  const flagB = playerB ? (eventOnly ? eventFlag(cards, match.eventId, playerB.id) : reputation(playerB)) : "clear";
  const penA = vpPenalty(cards, match, match.playerAId);
  const penB = match.playerBId ? vpPenalty(cards, match, match.playerBId) : 0;
  const shownA = match.scoreA - penA;
  const shownB = match.scoreB - penB;
  const tick = now ?? Date.now();
  const leftA = clockLeft(match.clockASec, match.clockRunning === "a", match.clockUpdatedAt, tick);
  const leftB = clockLeft(match.clockBSec, match.clockRunning === "b", match.clockUpdatedAt, tick);
  const clocks = () => ({
    clockA: leftA == null ? null : Math.round(leftA),
    clockB: leftB == null ? null : Math.round(leftB),
  });

  function save(result: MatchResult, clockRunning: ClockSide, fresh?: { clockA: number; clockB: number }, side = firstSide) {
    onSave({
      id: match.id,
      scoreA: Number(scoreA) || 0,
      scoreB: Number(scoreB) || 0,
      result,
      firstSide: side,
      clockA: fresh ? fresh.clockA : clocks().clockA,
      clockB: fresh ? fresh.clockB : clocks().clockB,
      clockRunning,
    });
  }

  return (
    <article className="rounded-3xl border border-line bg-surface p-4">
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex w-full items-start gap-3 text-left">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised font-medium tabular-nums text-fg">
          {match.tableNumber}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="font-medium text-fg">{match.nameA}</span>
              {recordA ? <span className="text-xs tabular-nums text-subtle">{recordA}</span> : null}
              <Flag flag={flagA} />
              {penA > 0 ? <span className="text-xs font-medium text-warn">−{penA} VP</span> : null}
            </span>
            <span className="font-display text-2xl leading-none tabular-nums text-fg">{shownA}</span>
          </span>
          <span className="mt-2 flex items-center gap-2">
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-muted">
              <span>{match.nameB ?? "Bye"}</span>
              {recordB ? <span className="text-xs tabular-nums text-subtle">{recordB}</span> : null}
              <Flag flag={flagB} />
              {penB > 0 ? <span className="text-xs font-medium text-warn">−{penB} VP</span> : null}
            </span>
            <span className="font-display text-2xl leading-none tabular-nums text-fg">{match.nameB ? shownB : ""}</span>
          </span>
          {match.result === "draw" || match.clockASec != null ? (
            <span className="mt-2 block text-sm text-subtle">
              {match.result === "draw" ? "Draw" : ""}
              {match.result === "draw" && match.clockASec != null ? " · " : ""}
              {match.clockASec != null ? "Penalty clock" : ""}
            </span>
          ) : null}
        </span>
      </button>
      {open && match.playerBId ? (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs text-subtle">
                {match.nameA}
                {penA > 0 ? ` · −${penA} VP` : ""}
              </span>
              <input
                inputMode="numeric"
                value={scoreA}
                onChange={(event) => setScoreA(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-bg px-3 tabular-nums text-fg outline-none focus-visible:border-accent"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-subtle">
                {match.nameB}
                {penB > 0 ? ` · −${penB} VP` : ""}
              </span>
              <input
                inputMode="numeric"
                value={scoreB}
                onChange={(event) => setScoreB(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-bg px-3 tabular-nums text-fg outline-none focus-visible:border-accent"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant={firstSide === "a" ? "quiet" : "ghost"}
              disabled={busy}
              onClick={() => {
                setFirstSide("a");
                save(match.result, match.clockRunning, undefined, "a");
              }}
            >
              {match.nameA.split(" ")[0]} went 1st
            </Button>
            <Button
              variant={firstSide === "b" ? "quiet" : "ghost"}
              disabled={busy}
              onClick={() => {
                setFirstSide("b");
                save(match.result, match.clockRunning, undefined, "b");
              }}
            >
              {match.nameB?.split(" ")[0]} went 1st
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="quiet" disabled={busy} onClick={() => save("a", match.clockRunning)}>
              {match.nameA.split(" ")[0]} wins
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => save("b", match.clockRunning)}>
              {match.nameB?.split(" ")[0]} wins
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => save("draw", match.clockRunning)}>
              Draw
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => save("pending", match.clockRunning)}>
              Clear
            </Button>
          </div>
          {match.playerAId ? (
            <YellowCall
              players={[
                { id: match.playerAId, name: match.nameA },
                ...(match.playerBId && match.nameB ? [{ id: match.playerBId, name: match.nameB }] : []),
              ]}
              busy={busy}
              onCard={onCard}
            />
          ) : null}
          <div className="rounded-2xl bg-bg p-3">
            <p className="text-sm text-muted">Penalty chess clock</p>
            {leftA == null || leftB == null ? (
              <Button
                className="mt-3 w-full"
                variant="ghost"
                disabled={busy}
                onClick={() => save(match.result, "a", { clockA: 600, clockB: 600 })}
              >
                Start 10:00 clocks
              </Button>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => save(match.result, "a")}
                  className={`h-16 rounded-xl border tabular-nums ${match.clockRunning === "a" ? "border-accent text-fg" : "border-line text-muted"}`}
                >
                  <span className="block text-xs">{match.nameA.split(" ")[0]}</span>
                  <span className="font-display text-2xl">{formatMS(leftA)}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => save(match.result, "b")}
                  className={`h-16 rounded-xl border tabular-nums ${match.clockRunning === "b" ? "border-accent text-fg" : "border-line text-muted"}`}
                >
                  <span className="block text-xs">{match.nameB?.split(" ")[0]}</span>
                  <span className="font-display text-2xl">{formatMS(leftB)}</span>
                </button>
                <Button className="col-span-2" variant="ghost" disabled={busy} onClick={() => save(match.result, "none")}>
                  Pause clocks
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </article>
  );
}

function YellowCall({
  players,
  busy,
  onCard,
}: {
  players: { id: string; name: string }[];
  busy: boolean;
  onCard: (input: { playerId: string; category: string; points: number }) => void;
}) {
  const [playerId, setPlayerId] = useState(players[0]?.id ?? "");
  const [category, setCategory] = useState("slow_play");
  const [points, setPoints] = useState(20);
  const reason = yellowReason(category) ?? YELLOW_REASONS[7];
  const taken = reason.min === reason.max ? reason.points : points;
  return (
    <form
      className="space-y-2 rounded-2xl bg-bg p-3"
      onSubmit={(submit) => {
        submit.preventDefault();
        if (!playerId) return;
        onCard({ playerId, category: reason.id, points: taken });
      }}
    >
      <p className="text-sm text-muted">Yellow card</p>
      <div className="grid grid-cols-2 gap-2">
        {players.map((player) => (
          <Button
            key={player.id}
            type="button"
            variant={playerId === player.id ? "quiet" : "ghost"}
            onClick={() => setPlayerId(player.id)}
          >
            {player.name.split(" ")[0]}
          </Button>
        ))}
      </div>
      <label className="block text-sm text-muted">
        Infraction
        <select
          value={reason.id}
          onChange={(input) => {
            const next = yellowReason(input.target.value);
            setCategory(input.target.value);
            if (next) setPoints(next.points);
          }}
          className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-fg"
        >
          {YELLOW_REASONS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} · {item.min === item.max ? `−${item.points}` : `−${item.min} to −${item.max}`} VP
            </option>
          ))}
        </select>
      </label>
      {reason.min !== reason.max ? (
        <Field
          label="Victory points, at least 10"
          inputMode="numeric"
          value={String(points)}
          onChange={(input) => setPoints(Number(input.target.value))}
        />
      ) : null}
      <Button type="submit" disabled={busy} className="w-full">
        Take {taken} VP
      </Button>
    </form>
  );
}

function Flag({ flag }: { flag: "clear" | "watch" | "card" }) {
  if (flag === "clear") return null;
  return <Badge tone={flag === "card" ? "danger" : "warn"}>{flag === "card" ? "Red card" : "Watch"}</Badge>;
}

function eventFlag(cards: Infraction[], eventId: string, playerId: string): "clear" | "watch" | "card" {
  const mine = cards.filter((card) => card.eventId === eventId && card.playerId === playerId);
  if (mine.some((card) => card.card === "red")) return "card";
  if (mine.filter((card) => card.card === "yellow").length >= 2) return "watch";
  return "clear";
}

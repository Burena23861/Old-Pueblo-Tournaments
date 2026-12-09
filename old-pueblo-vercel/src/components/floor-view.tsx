import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, Pause, Play, Tv } from "lucide-react";
import {
  closeEvent,
  endBreak,
  openNextRound,
  pauseClock,
  restartEvent,
  saveMatch,
  setRoundMinutes,
  setBreakMinutes,
  startBreak,
  startClock,
  issueCard,
} from "@/lib/opt/api";
import { auditList, eventRemaining, formatDay, formatHMS } from "@/lib/opt/logic";
import type { Desk, DeskEvent } from "@/lib/opt/types";
import { act } from "@/components/act";
import { BcpSync } from "@/components/bcp-sync";
import { QrCode } from "@/components/qr-code";
import { TableRow } from "@/components/table-row";
import { Badge, Button, Field, Sheet } from "@/components/ui";
import { useDeskUi } from "@/components/store";

export function FloorView({
  desk,
  event,
  now,
  refresh,
  onSelect,
}: {
  desk: Desk;
  event: DeskEvent;
  now: number | null;
  refresh: () => void;
  onSelect: (id: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [roundHours, setRoundHours] = useState(String(event.roundMinutes / 60));
  const [breakMin, setBreakMin] = useState(String(event.breakMinutes));
  const [picked, setPicked] = useState<{ eventId: string; round: number } | null>(null);
  const onBreak = event.clockKind === "lunch" || event.clockKind === "dinner";
  const remaining = now == null ? (onBreak ? event.breakMinutes : event.roundMinutes) * 60 : eventRemaining(event, now);
  const total = Math.max((onBreak ? event.breakMinutes : event.roundMinutes) * 60, 1);
  const elapsed = Math.min(100, Math.max(0, (1 - remaining / total) * 100));
  const rounds = [
    ...new Set(desk.matches.filter((match) => match.eventId === event.id).map((match) => match.roundNumber)),
  ].sort((a, b) => a - b);
  const pinned = picked?.eventId === event.id ? picked.round : null;
  const viewing = pinned != null && rounds.includes(pinned) ? pinned : event.currentRound;
  const lookingBack = viewing > 0 && viewing !== event.currentRound;
  const tables = desk.matches
    .filter((match) => match.eventId === event.id && match.roundNumber === viewing)
    .sort((a, b) => a.tableNumber - b.tableNumber);
  const liveTables = desk.matches.filter(
    (match) => match.eventId === event.id && match.roundNumber === event.currentRound,
  );
  const audits = listAudits(desk, event.id);
  const readyForNext =
    event.currentRound === 0 ||
    (liveTables.length > 0 && liveTables.every((match) => match.result !== "pending"));
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const openProxy = useDeskUi((state) => state.openProxy);

  useEffect(() => {
    setRoundHours(String(Math.round((event.roundMinutes / 60) * 100) / 100));
    setBreakMin(String(event.breakMinutes));
  }, [event.id, event.roundMinutes, event.breakMinutes]);

  async function run(work: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    await act(work, refresh, ok);
    setBusy(false);
  }

  function saveRoundTime() {
    const minutes = Math.round(Number(roundHours) * 60);
    if (!Number.isFinite(minutes) || minutes === event.roundMinutes) return;
    void run(() => setRoundMinutes({ data: { eventId: event.id, minutes } }), "Round time set");
  }

  function saveBreakTime() {
    const minutes = Math.round(Number(breakMin));
    if (!Number.isFinite(minutes) || minutes === event.breakMinutes) return;
    void run(() => setBreakMinutes({ data: { eventId: event.id, minutes } }), "Break time set");
  }

  if (openId == null || event.id !== openId) {
    const active = desk.events.filter((item) => item.status === "live");
    const upcoming = desk.events.filter((item) => item.status === "upcoming");
    return (
      <div className="space-y-5">
        <section className="space-y-3">
          <h2 className="font-display text-3xl text-fg">Active</h2>
          {active.length === 0 ? <p className="text-sm text-subtle">No tournament is live.</p> : null}
          {active.map((item) => (
            <EventPick key={item.id} item={item} now={now} onOpen={() => {
              onSelect(item.id);
              setOpenId(item.id);
            }} />
          ))}
        </section>
        <section className="space-y-3">
          <h2 className="font-display text-3xl text-fg">Upcoming</h2>
          {upcoming.length === 0 ? <p className="text-sm text-subtle">No upcoming tournaments.</p> : null}
          {upcoming.map((item) => (
            <EventPick key={item.id} item={item} now={now} onOpen={() => {
              onSelect(item.id);
              setOpenId(item.id);
            }} />
          ))}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Button className="w-full" variant="ghost" onClick={() => setOpenId(null)}>
        Back
      </Button>
      <section className="rounded-3xl border border-line bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {onBreak ? "Break" : event.currentRound > 0 ? `Round ${event.currentRound} of ${event.roundCount}` : "Not started"}
            {event.timerStatus === "paused" ? " · Paused" : ""}
            {event.timerStatus === "ended" ? " · Time" : ""}
          </p>
          {remaining <= 30 * 60 && event.timerStatus === "running" && !onBreak ? <Badge tone="warn">Closing window</Badge> : null}
        </div>
        <p className={`mt-2 font-display text-6xl leading-none tabular-nums text-fg ${now == null ? "opacity-0" : ""}`}>
          {formatHMS(remaining)}
        </p>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-raised">
          <div className="h-full bg-accent" style={{ width: `${elapsed}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Field
            label="Round hours"
            inputMode="decimal"
            value={roundHours}
            onChange={(input) => setRoundHours(input.target.value)}
            onBlur={saveRoundTime}
          />
          <Field
            label="Break minutes"
            inputMode="numeric"
            value={breakMin}
            onChange={(input) => setBreakMin(input.target.value)}
            onBlur={saveBreakTime}
          />
        </div>
        <div className="mt-2">
          {onBreak ? (
            <Button
              className="w-full"
              variant="quiet"
              disabled={busy || event.status === "complete"}
              onClick={() => run(() => endBreak({ data: { eventId: event.id } }), "Back to the round clock")}
            >
              End break
            </Button>
          ) : (
            <Button
              className="w-full"
              variant="quiet"
              disabled={busy || event.status === "complete"}
              onClick={() =>
                run(
                  () => startBreak({ data: { eventId: event.id, kind: "lunch", minutes: Math.round(Number(breakMin)) } }),
                  "Break started",
                )
              }
            >
              Break
            </Button>
          )}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {event.timerStatus === "running" ? (
            <Button disabled={busy || event.status === "complete"} onClick={() => run(() => pauseClock({ data: { eventId: event.id } }))}>
              <Pause className="size-4" />
              Pause
            </Button>
          ) : (
            <Button
              disabled={busy || event.status === "complete" || event.currentRound < 1}
              onClick={() => run(() => startClock({ data: { eventId: event.id } }), "Clock running")}
            >
              <Play className="size-4" />
              Start clock
            </Button>
          )}
          <Button variant="ghost" onClick={() => setQrOpen(true)}>
            <Tv className="size-4" />
            Cast
          </Button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {event.currentRound > 0 && event.currentRound >= event.roundCount ? (
            <Button
              variant={closing ? "danger" : "quiet"}
              disabled={busy || event.status === "complete"}
              onClick={() => {
                if (event.status === "complete") return;
                if (!closing) {
                  setClosing(true);
                  return;
                }
                setClosing(false);
                void run(() => closeEvent({ data: { eventId: event.id } }), "Tournament closed");
              }}
            >
              {event.status === "complete" ? "Closed" : closing ? "Confirm close" : "Close tournament"}
            </Button>
          ) : readyForNext ? (
            <Button
              variant="quiet"
              disabled={busy || event.status === "complete"}
              onClick={() =>
                run(() => openNextRound({ data: { eventId: event.id, force: false } }), "Next round is live")
              }
            >
              {event.currentRound === 0 ? "Open round 1" : "Open next round"}
            </Button>
          ) : (
            <Button
              variant="quiet"
              disabled={busy || event.status === "complete"}
              onClick={() =>
                run(() => openNextRound({ data: { eventId: event.id, force: true } }), "Paired the next round")
              }
            >
              Pair anyway
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={async () => {
              if (typeof Notification === "undefined") {
                toast("Notices stay inside the desk on this browser");
                return;
              }
              const perm = await Notification.requestPermission();
              toast(perm === "granted" ? "This phone will get round notices" : "Browser alerts are off");
            }}
          >
            <Bell className="size-4" />
            Notices
          </Button>
        </div>
        <Button
          className="mt-2 w-full"
          variant={restarting ? "danger" : "ghost"}
          disabled={
            busy ||
            event.status === "complete" ||
            (event.currentRound === 0 &&
              event.timerStatus === "idle" &&
              !desk.matches.some((match) => match.eventId === event.id))
          }
          onClick={() => {
            if (!restarting) {
              setRestarting(true);
              return;
            }
            setRestarting(false);
            setPicked(null);
            void run(() => restartEvent({ data: { eventId: event.id } }), "Current restarted");
          }}
        >
          {restarting ? "Confirm restart" : "Restart"}
        </Button>
        {restarting ? (
          <p className="mt-2 text-sm text-subtle">Clears pairings, scores, and the clock. Players and cards stay.</p>
        ) : null}
        {event.warned30 || event.warned15 || event.warned5 ? (
          <p className="mt-3 text-sm text-subtle">
            Sent {["30", "15", "5"].filter((mark) => (mark === "30" ? event.warned30 : mark === "15" ? event.warned15 : event.warned5)).join(", ")} minute notice
          </p>
        ) : null}
      </section>

      <BcpSync event={event} refresh={refresh} />

      {audits.length ? (
        <section className="rounded-3xl border border-line bg-surface p-4">
          <h2 className="font-medium text-fg">Proxy approval</h2>
          <ul className="mt-3 space-y-3">
            {audits.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="text-sm font-medium text-fg"
                  onClick={() => {
                    const model = desk.models.find(
                      (entry) =>
                        entry.playerId === item.playerId &&
                        entry.eventId === event.id &&
                        (entry.status === "pending" || entry.status === "rejected"),
                    );
                    openProxy(event.id, model?.id ?? null);
                  }}
                >
                  {item.name}
                </button>
                {item.issues.map((issue) => (
                  <p key={issue} className="text-sm text-warn">
                    {issue}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="text-sm font-medium text-muted">
            {viewing > 0 ? `Tables · round ${viewing}` : "Tables"}
          </h2>
          {lookingBack ? (
            <button type="button" className="text-sm text-fg" onClick={() => setPicked(null)}>
              Back to live
            </button>
          ) : null}
        </div>
        {rounds.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {rounds.map((number) => (
              <Button
                key={number}
                className="shrink-0"
                variant={viewing === number ? "quiet" : "ghost"}
                onClick={() => setPicked(number === event.currentRound ? null : { eventId: event.id, round: number })}
              >
                Round {number}
                {number === event.currentRound ? " · live" : ""}
              </Button>
            ))}
          </div>
        ) : null}
        {tables.length === 0 ? (
          <p className="rounded-3xl border border-line bg-surface p-4 text-sm text-muted">No pairings yet.</p>
        ) : (
          tables.map((match) => (
            <TableRow
              key={match.id}
              match={match}
              players={desk.players}
              cards={desk.infractions}
              matches={desk.matches}
              eventOnly
              now={now}
              busy={busy}
              onSave={(patch) => run(() => saveMatch({ data: patch }), "Table saved")}
              onCard={(input) =>
                run(
                  () =>
                    issueCard({
                      data: { eventId: event.id, card: "yellow", ...input },
                    }),
                  `${input.points} victory points off the score`,
                )
              }
            />
          ))
        )}
      </section>

      <Sheet open={qrOpen} onOpenChange={setQrOpen} title="Cast the clock">
        <p className="text-sm text-muted">Open this on a venue TV. It shows the round or break clock.</p>
        <div className="mt-4">
          <QrCode value={`${origin}/cast/${event.castToken}`} />
        </div>
        <div className="mt-4 grid gap-2">
          <Button
            onClick={async () => {
              await navigator.clipboard.writeText(`${origin}/cast/${event.castToken}`);
              toast("Cast link copied");
            }}
          >
            Copy TV link
          </Button>
          <Button variant="ghost" onClick={() => window.open(`/cast/${event.castToken}`, "_blank")}>
            Open cast view
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function listAudits(desk: Desk, eventId: string) {
  return desk.registrations
    .filter((reg) => reg.eventId === eventId && reg.status === "registered" && reg.lockedList)
    .map((reg) => {
      const player = desk.players.find((item) => item.id === reg.playerId);
      const issues = auditList(
        reg.lockedList,
        desk.models.filter((model) => model.playerId === reg.playerId),
      );
      return { id: reg.id, playerId: reg.playerId, name: player?.displayName ?? "Player", issues };
    })
    .filter((item) => item.issues.length);
}

function EventPick({
  item,
  now,
  onOpen,
}: {
  item: DeskEvent;
  now: number | null;
  onOpen: () => void;
}) {
  const onBreak = item.clockKind === "lunch" || item.clockKind === "dinner";
  const live = item.status === "live";
  const seconds =
    now == null ? (onBreak ? item.breakMinutes : item.roundMinutes) * 60 : eventRemaining(item, now);
  const round = onBreak
    ? "Break"
    : item.currentRound > 0
      ? `Round ${item.currentRound} of ${item.roundCount}`
      : "Not started";
  const mark = item.timerStatus === "paused" ? "Paused" : item.timerStatus === "ended" ? "Time" : "";
  return (
    <Button className="h-auto w-full justify-between py-3" variant="ghost" onClick={onOpen}>
      <span className="min-w-0 text-left">
        <span className="block font-medium">{item.name}</span>
        <span className="mt-1 block text-sm font-normal text-muted">
          {live
            ? [round, mark].filter(Boolean).join(" · ")
            : [formatDay(item.startsOn), item.venue].filter(Boolean).join(" · ") || "No date"}
        </span>
      </span>
      {live ? (
        <span className="font-display text-2xl tabular-nums text-fg">{formatHMS(seconds)}</span>
      ) : (
        <span className="text-sm font-normal text-subtle">Upcoming</span>
      )}
    </Button>
  );
}

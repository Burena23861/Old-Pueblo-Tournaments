import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gavel, LayoutDashboard, ListOrdered, Shield } from "lucide-react";
import { toast } from "sonner";
import { UserButton } from "@/lib/auth/gates";
import { signOut } from "@/lib/auth/client";
import { PENDING_APPROVAL } from "@/lib/opt/admin-email";
import { Button } from "@/components/ui";
import { AdminAccounts } from "@/components/accounts-sheet";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { checkInTo, endClock, loadDesk, markWarning } from "@/lib/opt/api";
import { eventRemaining } from "@/lib/opt/logic";
import type { DeskEvent, TabId } from "@/lib/opt/types";
import { FloorView } from "@/components/floor-view";
import { LineView } from "@/components/line-view";
import { Mark } from "@/components/mark";
import { NewEvent } from "@/components/new-event";
import { PlayersView } from "@/components/players-view";
import { useDeskUi } from "@/components/store";
import { ToLog } from "@/components/to-log";
import { VaultView } from "@/components/vault-view";

const TABS: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "floor", label: "Current", icon: LayoutDashboard },
  { id: "vault", label: "Vault", icon: Shield },
  { id: "players", label: "Players", icon: Gavel },
  { id: "line", label: "Tournaments", icon: ListOrdered },
];

export function Console() {
  // Pull the desk every 5 seconds so every signed-in device (TO, judges) stays in step.
  // Paused while the app is in the background to save battery and server time.
  const query = useQuery({
    queryKey: ["desk"],
    queryFn: () => loadDesk(),
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const client = useQueryClient();
  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: ["desk"] });
  }, [client]);
  const { tab, setTab, eventId, setEventId } = useDeskUi();
  const user = useCurrentUser();
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const desk = query.data;
  const live = desk?.events.find((item) => item.status === "live") ?? desk?.events[0] ?? null;
  const event = desk?.events.find((item) => item.id === eventId) ?? live;

  useEffect(() => {
    if (!eventId && event) setEventId(event.id);
  }, [event, eventId, setEventId]);

  useEffect(() => {
    if (!user || query.isPending) return;
    const key = `opt-to:${user.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    void checkInTo({ data: { name: user.displayName ?? "" } })
      .then(() => refresh())
      .catch(() => {
        try {
          sessionStorage.removeItem(key);
        } catch {
          /* the next open can try again */
        }
      });
  }, [user, query.isPending, refresh]);

  if (!desk && query.error?.message === PENDING_APPROVAL) {
    // Signed up but not approved yet. The desk keeps checking every few seconds,
    // so it opens by itself once the organizer approves the account.
    return (
      <main className="mx-auto min-h-dvh max-w-3xl px-4 py-8">
        <Mark className="size-16" />
        <p className="mt-4 text-sm text-muted">Old Pueblo</p>
        <h1 className="mt-2 font-display text-4xl text-fg">Waiting for approval</h1>
        <p className="mt-3 max-w-prose text-base leading-relaxed text-muted">
          Your account is set up. The organizer needs to approve it before you can use the desk. This page opens the
          desk by itself as soon as they do.
        </p>
        <Button
          variant="ghost"
          className="mt-6"
          onClick={() => signOut().catch(() => toast.error("Couldn't sign out. Try again."))}
        >
          Sign out
        </Button>
      </main>
    );
  }

  if (query.isPending || !desk) {
    return (
      <main className="mx-auto min-h-dvh max-w-3xl px-4 py-8">
        <Mark className="size-16" />
        <p className="mt-4 text-sm text-muted">Old Pueblo</p>
        <h1 className="mt-2 font-display text-4xl text-fg">Opening the desk</h1>
        {query.error ? <p className="mt-4 text-sm text-danger">{query.error.message}</p> : null}
      </main>
    );
  }

  const upcomingIds = new Set(desk.events.filter((item) => item.status === "upcoming").map((item) => item.id));
  const pending = desk.models.filter(
    (model) => model.status === "pending" && model.eventId != null && upcomingIds.has(model.eventId),
  ).length;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line px-4 py-6 md:flex">
        <Mark className="size-20" />
        <p className="mt-4 font-display text-2xl leading-none text-fg">Old Pueblo</p>
        <p className="mt-1 text-sm text-muted">Floor desk</p>
        <nav className="mt-8 flex flex-col gap-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex h-11 items-center gap-2 rounded-xl px-3 text-left text-sm ${tab === item.id ? "bg-raised text-fg" : "text-muted"}`}
            >
              <item.icon className="size-4" />
              {item.label}
              <Count tab={item.id} pending={pending} />
            </button>
          ))}
        </nav>
      </aside>
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 pb-28 md:py-6">
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 md:hidden">
              <Mark className="size-9" />
              <p className="text-sm text-muted">Old Pueblo</p>
            </div>
            <ToLog logins={desk.logins} refresh={refresh} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <AdminAccounts />
            <div className="user-slot">
              <UserButton />
            </div>
          </div>
        </header>
        {event ? <RoundWatch event={event} refresh={refresh} /> : null}
        {tab === "floor" ? (
          event ? (
            <FloorView desk={desk} event={event} now={now} refresh={refresh} onSelect={setEventId} />
          ) : (
            <p className="text-sm text-subtle">Add a tournament first.</p>
          )
        ) : null}
        {tab === "vault" ? (
          event ? <VaultView desk={desk} event={event} refresh={refresh} /> : <p className="text-sm text-subtle">Add a tournament first.</p>
        ) : null}
        {tab === "players" ? (
          event ? <PlayersView desk={desk} event={event} refresh={refresh} /> : <p className="text-sm text-subtle">Add a tournament first.</p>
        ) : null}
        {tab === "line" ? (
          <LineView desk={desk} event={event} refresh={refresh} onAdd={() => setAdding(true)} />
        ) : null}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid grid-cols-4">
          {TABS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex h-16 w-full flex-col items-center justify-center gap-1 px-1 text-center text-[11px] leading-tight ${tab === item.id ? "text-fg" : "text-subtle"}`}
              >
                <span className="relative">
                  <item.icon className="size-5" />
                  <Count tab={item.id} pending={pending} dot />
                </span>
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <NewEvent open={adding} onOpenChange={setAdding} players={desk.players} staff={desk.staff} refresh={refresh} onCreated={setEventId} />
    </div>
  );
}

function Count({
  tab,
  pending,
  dot = false,
}: {
  tab: TabId;
  pending: number;
  dot?: boolean;
}) {
  const value = tab === "vault" ? pending : 0;
  if (!value) return null;
  if (dot) {
    return <span className="absolute -top-1 -right-2 grid min-w-4 place-items-center rounded-full bg-warn px-1 text-[10px] text-accent-fg">{value}</span>;
  }
  return <span className="ml-auto tabular-nums text-xs text-warn">{value}</span>;
}

function RoundWatch({ event, refresh }: { event: DeskEvent; refresh: () => void }) {
  const [now, setNow] = useState<number | null>(null);
  const sent = useState(() => new Set<string>())[0];
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (now == null || event.timerStatus !== "running") return;
    const remaining = eventRemaining(event, now);
    const base = `${event.id}:${event.clockKind}:${event.currentRound}`;
    if (event.clockKind === "round") {
      const marks = [
        [30 * 60, "30", event.warned30],
        [15 * 60, "15", event.warned15],
        [5 * 60, "5", event.warned5],
      ] as const;
      for (const [sec, mark, already] of marks) {
        const key = `${base}:${mark}`;
        if (remaining <= sec && remaining > 0 && !already && !sent.has(key)) {
          sent.add(key);
          const label = `${mark} minutes left in round ${event.currentRound}`;
          void markWarning({ data: { eventId: event.id, mark } })
            .then(() => {
              toast(label);
              if (typeof Notification !== "undefined" && Notification.permission === "granted") {
                new Notification("Old Pueblo", { body: label });
              }
              refresh();
            })
            .catch(() => sent.delete(key));
        }
      }
    }
    const endKey = `${base}:end`;
    if (remaining <= 0 && !sent.has(endKey)) {
      sent.add(endKey);
      const label = event.clockKind === "round" ? "Round time is up" : "Break is over";
      void endClock({ data: { eventId: event.id } })
        .then(() => {
          toast(label);
          refresh();
        })
        .catch(() => sent.delete(endKey));
    }
  }, [event, now, refresh, sent]);
  return null;
}

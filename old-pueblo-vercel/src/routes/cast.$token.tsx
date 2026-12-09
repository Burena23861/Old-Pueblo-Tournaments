import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getCast } from "@/lib/opt/api";
import { eventRemaining, formatHMS } from "@/lib/opt/logic";
import type { CastState } from "@/lib/opt/types";
import { Mark } from "@/components/mark";

export const Route = createFileRoute("/cast/$token")({ component: CastPage });

function CastPage() {
  const { token } = Route.useParams();
  const [state, setState] = useState<CastState | null | undefined>(undefined);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    const pull = () => {
      void getCast({ data: { token } })
        .then((next) => {
          if (live) setState(next);
        })
        .catch(() => {
          if (live) setState(null);
        });
    };
    pull();
    const id = window.setInterval(pull, 2000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [token]);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  if (state === undefined) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <Mark className="size-28" />
      </main>
    );
  }
  if (!state) {
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <Mark className="size-16" />
          <p className="mt-4 font-display text-4xl text-fg">Old Pueblo</p>
          <p className="mt-3 text-muted">This cast link is not active.</p>
        </div>
      </main>
    );
  }
  const onBreak = state.clockKind === "lunch" || state.clockKind === "dinner";
  const remaining = now == null ? (onBreak ? state.breakMinutes : state.roundMinutes) * 60 : eventRemaining(state, now);
  const title = onBreak ? "Break" : state.currentRound > 0 ? `Round ${state.currentRound}` : "Standing by";
  return (
    <main className="flex min-h-dvh flex-col justify-between px-8 py-10">
      <div className="flex items-end justify-between gap-6">
        <div>
          <p className="text-sm tracking-wide text-muted">Old Pueblo · {state.venue}</p>
          <h1 className="mt-2 font-display text-4xl text-fg md:text-6xl">{state.name}</h1>
        </div>
        <Mark className="size-16 md:size-28" />
      </div>
      <div>
        <p className="text-xl text-muted">{title}</p>
        <p className={`font-display leading-none tabular-nums text-fg text-[clamp(4.5rem,18vw,14rem)] ${now == null ? "opacity-0" : ""}`}>
          {formatHMS(remaining)}
        </p>
        <p className="mt-3 text-muted">
          {state.timerStatus === "paused" ? "Paused" : state.timerStatus === "ended" ? "Time" : onBreak ? "Break" : state.game}
        </p>
      </div>
      <p className="text-sm text-subtle">Venue clock</p>
    </main>
  );
}

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { pullBcp } from "@/lib/opt/api";
import type { DeskEvent } from "@/lib/opt/types";
import { act } from "@/components/act";
import { Button } from "@/components/ui";

export function BcpSync({ event, refresh }: { event: DeskEvent; refresh: () => void }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!event.bcpEventId) return;
    const tick = window.setInterval(() => {
      void pullBcp({ data: { eventId: event.id, link: event.bcpEventId } })
        .then((result) => {
          if (result.updated > 0) refresh();
        })
        .catch(() => undefined);
    }, 90_000);
    return () => window.clearInterval(tick);
  }, [event.bcpEventId, event.id, refresh]);

  return (
    <section className="rounded-3xl border border-line bg-surface p-4">
      <h2 className="font-medium text-fg">Best Coast Pairings</h2>
      {event.bcpEventId ? (
        <>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            This event is linked. Pull the scores players entered in BCP. A score you type here stays until you clear it.
          </p>
          <Button
            className="mt-3 w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const result = await act(
                () => pullBcp({ data: { eventId: event.id, link: event.bcpEventId } }),
                refresh,
              );
              setBusy(false);
              if (!result) return;
              toast(
                result.updated
                  ? `${result.updated} scores from BCP${result.unmatched ? `. ${result.unmatched} names did not match` : ""}`
                  : result.unmatched
                    ? "No scores yet. Names on this desk have to match BCP."
                    : "No submitted scores on BCP yet",
              );
            }}
          >
            Pull scores
          </Button>
        </>
      ) : (
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Link the BCP event on Tournaments. Scores show up here after the roster is pulled.
        </p>
      )}
    </section>
  );
}

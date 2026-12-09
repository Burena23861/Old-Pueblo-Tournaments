import { useState } from "react";
import { checkInTo } from "@/lib/opt/api";
import type { ToLogin } from "@/lib/opt/types";
import { act } from "@/components/act";
import { Button, Field, Sheet } from "@/components/ui";

export function ToLog({
  logins,
  refresh,
}: {
  logins: ToLogin[];
  refresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const current = logins[0];

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-2 text-left text-sm text-muted">
        {current ? (
          <>
            On the desk · <span className="text-fg">{current.name}</span>
          </>
        ) : (
          "No organizer checked in"
        )}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Who is on the desk">
        <p className="text-sm leading-relaxed text-muted">
          Opening the desk logs the signed-in organizer. If another TO takes the phone, check them in under their name.
        </p>
        <ul className="mt-4 divide-y divide-line">
          {logins.length === 0 ? <li className="py-3 text-sm text-subtle">No sign-ins yet.</li> : null}
          {logins.map((login, index) => (
            <li key={login.id} className="flex items-baseline justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm text-fg">
                  {login.name}
                  {index === 0 ? <span className="text-muted"> · on the desk</span> : null}
                </p>
                {login.email ? <p className="truncate text-xs text-subtle">{login.email}</p> : null}
              </div>
              <time className="shrink-0 text-xs text-subtle tabular-nums" dateTime={login.signedInAt}>
                {when(login.signedInAt)}
              </time>
            </li>
          ))}
        </ul>
        <form
          className="mt-4 space-y-3"
          onSubmit={async (submit) => {
            submit.preventDefault();
            setBusy(true);
            const saved = await act(() => checkInTo({ data: { name } }), refresh, `${name.trim()} is on the desk`);
            setBusy(false);
            if (saved) {
              setName("");
              setOpen(false);
            }
          }}
        >
          <Field
            label="Another TO"
            value={name}
            onChange={(input) => setName(input.target.value)}
            placeholder="Name"
            required
            autoComplete="name"
          />
          <Button type="submit" disabled={busy} className="w-full">
            Check them in
          </Button>
        </form>
      </Sheet>
    </>
  );
}

function when(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

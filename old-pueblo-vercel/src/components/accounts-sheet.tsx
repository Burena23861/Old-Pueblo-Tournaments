import { useEffect, useState } from "react";
import { act } from "@/components/act";
import { Button, Field, Sheet } from "@/components/ui";
import { amIAdmin, deleteAccount, listAccounts, resetPassword, setApproval, type AdminAccount } from "@/lib/opt/admin";

/** Header button + sheet that only the site admin sees. */
export function AdminAccounts() {
  const [admin, setAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    amIAdmin()
      .then((result) => {
        if (live) setAdmin(result.admin);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!admin) return null;
  return (
    <>
      <Button variant="ghost" className="h-11 px-3 text-sm" onClick={() => setOpen(true)}>
        Accounts
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Accounts">
        {open ? <AccountList /> : null}
      </Sheet>
    </>
  );
}

function day(value: string | null) {
  if (!value) return "never";
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function AccountList() {
  const [accounts, setAccounts] = useState<AdminAccount[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [deleteFor, setDeleteFor] = useState<string | null>(null);
  const [password, setPassword] = useState("");

  const load = () => {
    listAccounts()
      .then((rows) => {
        setAccounts(rows);
        setError("");
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Couldn't load accounts"));
  };
  useEffect(load, []);

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!accounts) return <p className="text-sm text-muted">Loading accounts…</p>;

  return (
    <div>
      <p className="text-sm leading-relaxed text-muted">
        {accounts.length} {accounts.length === 1 ? "account" : "accounts"}, newest first. Only you can see this. Approved
        accounts share one desk and can see and change everything on it.
      </p>
      <ul className="mt-3 divide-y divide-line">
        {accounts.map((account) => (
          <li key={account.id} className="py-3">
            <p className="font-medium text-fg">
              {account.name || "No name"}
              {account.isYou ? (
                <span className="ml-2 text-xs font-normal text-subtle">You · admin</span>
              ) : account.approved ? (
                <span className="ml-2 text-xs font-normal text-ok">Approved</span>
              ) : (
                <span className="ml-2 text-xs font-normal text-warn">Waiting for approval</span>
              )}
            </p>
            <p className="break-all text-sm text-muted">{account.email}</p>
            <p className="mt-1 text-xs leading-relaxed text-subtle">
              Created {day(account.createdAt)} · Last active {day(account.lastActiveAt)}
              <br />
              {account.signedInDevices} signed-in {account.signedInDevices === 1 ? "device" : "devices"}
            </p>

            {resetFor === account.id ? (
              <form
                className="mt-3 space-y-2"
                onSubmit={async (submit) => {
                  submit.preventDefault();
                  setBusy(true);
                  const done = await act(
                    () => resetPassword({ data: { userId: account.id, password } }),
                    load,
                    account.isYou ? "Your password is changed" : `New password set. ${account.email} is signed out everywhere.`,
                  );
                  setBusy(false);
                  if (done) {
                    setResetFor(null);
                    setPassword("");
                  }
                }}
              >
                <Field
                  label="New password (8+ characters)"
                  type="text"
                  autoComplete="new-password"
                  value={password}
                  minLength={8}
                  maxLength={128}
                  onChange={(input) => setPassword(input.target.value)}
                />
                <p className="text-xs text-subtle">Send it to them yourself. They can sign in with it right away.</p>
                <div className="flex gap-2">
                  <Button type="submit" disabled={busy || password.length < 8}>
                    Set password
                  </Button>
                  <Button variant="quiet" onClick={() => setResetFor(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : deleteFor === account.id ? (
              <div className="mt-3 rounded-2xl border border-danger/40 p-3">
                <p className="text-sm leading-relaxed text-fg">
                  Delete {account.email}? They can no longer sign in. Tournaments, players and scores on the shared desk
                  stay. This can't be undone.
                </p>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await act(() => deleteAccount({ data: { userId: account.id } }), load, "Account deleted");
                      setBusy(false);
                      setDeleteFor(null);
                    }}
                  >
                    Delete account
                  </Button>
                  <Button variant="quiet" onClick={() => setDeleteFor(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {account.isYou ? null : account.approved ? (
                  <Button
                    variant="ghost"
                    className="h-11 px-3 text-sm"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await act(
                        () => setApproval({ data: { userId: account.id, approved: false } }),
                        load,
                        `${account.email} can no longer use the desk`,
                      );
                      setBusy(false);
                    }}
                  >
                    Remove access
                  </Button>
                ) : (
                  <Button
                    disabled={busy}
                    className="h-11 px-3 text-sm"
                    onClick={async () => {
                      setBusy(true);
                      await act(
                        () => setApproval({ data: { userId: account.id, approved: true } }),
                        load,
                        `${account.email} approved`,
                      );
                      setBusy(false);
                    }}
                  >
                    Approve
                  </Button>
                )}
                {account.hasPassword ? (
                  <Button
                    variant="ghost"
                    className="h-11 px-3 text-sm"
                    onClick={() => {
                      setDeleteFor(null);
                      setPassword("");
                      setResetFor(account.id);
                    }}
                  >
                    Reset password
                  </Button>
                ) : null}
                {account.isYou ? null : (
                  <Button
                    variant="ghost"
                    className="h-11 px-3 text-sm text-danger"
                    onClick={() => {
                      setResetFor(null);
                      setDeleteFor(account.id);
                    }}
                  >
                    Delete
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
